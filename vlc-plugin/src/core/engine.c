/* GPU engine, see engine.h.
 * SPDX-License-Identifier: LGPL-2.1-or-later */
#define VK_NO_PROTOTYPES
#include <vulkan/vulkan.h>

#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#ifdef _WIN32
# ifndef WIN32_LEAN_AND_MEAN
#  define WIN32_LEAN_AND_MEAN
# endif
# include <windows.h>
#else
# include <dlfcn.h>
#endif

#include "engine.h"
#include "nvfruc.h"

#include "import.h"
#include "lut.h"
#include "direct.h"
#include "down.h"
#include "search.h"
#include "median.h"
#include "project.h"
#include "bilateral.h"
#include "nvflow.h"
#include "warp.h"

#define MAX_LEVELS 6
#define LUT_SIZE 64
#define TIMEOUT_NS 1000000000ull

#define INSTANCE_FUNCS(F) \
    F(DestroyInstance) F(EnumeratePhysicalDevices) \
    F(GetPhysicalDeviceProperties) F(GetPhysicalDeviceFeatures) \
    F(GetPhysicalDeviceMemoryProperties) F(GetPhysicalDeviceFormatProperties) \
    F(GetPhysicalDeviceQueueFamilyProperties) F(CreateDevice) \
    F(EnumerateDeviceExtensionProperties) F(GetDeviceProcAddr)

#define DEVICE_FUNCS(F) \
    F(DestroyDevice) F(GetDeviceQueue) F(DeviceWaitIdle) \
    F(CreateBuffer) F(DestroyBuffer) F(GetBufferMemoryRequirements) \
    F(BindBufferMemory) F(CreateImage) F(DestroyImage) \
    F(GetImageMemoryRequirements) F(BindImageMemory) \
    F(CreateImageView) F(DestroyImageView) F(AllocateMemory) F(FreeMemory) \
    F(MapMemory) F(InvalidateMappedMemoryRanges) F(CreateSampler) \
    F(DestroySampler) F(CreateDescriptorSetLayout) \
    F(DestroyDescriptorSetLayout) F(CreatePipelineLayout) \
    F(DestroyPipelineLayout) F(CreateShaderModule) F(DestroyShaderModule) \
    F(CreateComputePipelines) F(DestroyPipeline) F(CreateDescriptorPool) \
    F(DestroyDescriptorPool) F(AllocateDescriptorSets) \
    F(UpdateDescriptorSets) F(CreateCommandPool) F(DestroyCommandPool) \
    F(AllocateCommandBuffers) F(BeginCommandBuffer) F(EndCommandBuffer) \
    F(CmdPipelineBarrier) F(CmdBindPipeline) F(CmdBindDescriptorSets) \
    F(CmdPushConstants) F(CmdDispatch) F(CmdCopyImage) \
    F(CreateFence) F(DestroyFence) \
    F(CreateQueryPool) F(DestroyQueryPool) F(CmdResetQueryPool) \
    F(CmdWriteTimestamp) F(GetQueryPoolResults) \
    F(ResetFences) F(WaitForFences) F(QueueSubmit)

enum { P_LUT, P_DIRECT, P_IMPORT, P_DOWN, P_SEARCH, P_MEDIAN, P_PROJECT,
       P_BILATERAL, P_NVFLOW, P_WARP, P_COUNT };

struct image { VkImage img; VkDeviceMemory mem; VkImageView view; int w, h; };
struct buffer { VkBuffer buf; VkDeviceMemory mem; uint8_t *map; bool coherent; };

struct lut_pc
{
    int32_t mode;
    float peak, target, exposure, contrast, saturation, shadows, look;
    float top;
};
struct import_pc
{
    int32_t size[2], pitch[2], chroma[2];
    int32_t wide, shift, semiplanar;
    float maxcode;
    int32_t color;
    float to8, src[2], dst[2];
    int32_t fullrange;
    float top;
    int32_t base;                       /* direct only */
};
struct search_pc { float scale; int32_t coarsest, radius; float lambda; };
struct project_pc { float t; int32_t drawn; };
struct warp_pc
{
    int32_t size[2], offset[2];
    int32_t pitch, chroma, semiplanar, wide, shift;
    float maxcode, t;
    int32_t copy, fast, drawn;
    float blend, sharpness;
};

struct engine
{
    struct engine_config cfg;
    nvfruc_t *fruc;
    void *lib;
#define DECLARE(name) PFN_vk##name name;
    INSTANCE_FUNCS(DECLARE)
    DEVICE_FUNCS(DECLARE)
#undef DECLARE

    VkInstance instance;
    uint32_t api_version;
    VkPhysicalDevice gpu;
    VkPhysicalDeviceMemoryProperties memory;
    char name[VK_MAX_PHYSICAL_DEVICE_NAME_SIZE];
    char backend_name[128];
    uint32_t vendor_id;
    uint32_t family;
    VkDevice dev;
    VkQueue queue;

    /* Optional NVIDIA Hardware Optical Flow Accelerator (VK_NV_optical_flow) */
    bool use_nv_ofa;
    uint32_t ofa_family;
    VkQueue ofa_queue;
    VkCommandPool ofa_cmds;
    VkCommandBuffer ofa_cmd;
    VkFence ofa_fence;
    struct image ofa_in[2], ofa_flow[2];
#ifdef VK_NV_optical_flow
    VkOpticalFlowSessionNV ofa_session;
    PFN_vkGetPhysicalDeviceOpticalFlowImageFormatsNV fn_ofa_formats;
    PFN_vkCreateOpticalFlowSessionNV fn_ofa_create;
    PFN_vkDestroyOpticalFlowSessionNV fn_ofa_destroy;
    PFN_vkBindOpticalFlowSessionImageNV fn_ofa_bind;
    PFN_vkCmdOpticalFlowExecuteNV fn_ofa_exec;
#endif

    VkSampler sampler, nearest_sampler;
    VkDescriptorSetLayout set_layout;
    VkPipelineLayout layout;
    VkPipeline pipe[P_COUNT];
    VkDescriptorPool sets;
    VkCommandPool cmds;
    VkCommandBuffer cmd;
    VkFence fence;
    bool pending;                       /* a submission may still be running */

    /* Byte layout shared by the input buffer and each output */
    int planes, bps;
    int row[3], lines[3], stride[3], offset[3];
    size_t frame_size;
    struct buffer in, out;

    int levels;
    struct image lut;
    struct image y[2], uv[2];           /* per slot */
    struct image pyr[2][MAX_LEVELS + 1];
    struct image raw[2][MAX_LEVELS + 1], mv[2][MAX_LEVELS + 1]; /* fwd, bwd */
    struct image field_raw[ENGINE_MAX_OUT], field[ENGINE_MAX_OUT];

    /* Indexed by the slot that holds the current picture */
    VkDescriptorSet s_lut, s_import[2], s_down[2][MAX_LEVELS + 1];
    VkDescriptorSet s_search[2][2][MAX_LEVELS + 1], s_median[2][MAX_LEVELS + 1];
    VkDescriptorSet s_nvflow[2];
    VkDescriptorSet s_project[2][ENGINE_MAX_OUT], s_field[2][ENGINE_MAX_OUT],
                    s_warp[2][ENGINE_MAX_OUT];

    int slot;
    int pushed;                         /* pictures seen, up to 2 */
    bool fresh, fast, searched;
    float eff_sharpness;
    double last_ms;
#ifdef ENGINE_PROFILE
    VkQueryPool queries;
    int marks, kind[256];
    double spent[P_COUNT];
    int calls;
#endif
};

static void say(engine_t *e, const char *msg)
{
    if (e->cfg.log != NULL)
        e->cfg.log(e->cfg.opaque, msg);
}

static double now_ms(void)
{
#ifdef _WIN32
    static LARGE_INTEGER freq;
    LARGE_INTEGER counter;
    if (freq.QuadPart == 0)
        QueryPerformanceFrequency(&freq);
    QueryPerformanceCounter(&counter);
    return (double)counter.QuadPart * 1e3 / (double)freq.QuadPart;
#else
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return ts.tv_sec * 1e3 + ts.tv_nsec / 1e6;
#endif
}

static PFN_vkGetInstanceProcAddr load_vulkan(engine_t *e, int *index)
{
#ifdef _WIN32
    if (*index != 0)
        return NULL;
    *index = 1;
    e->lib = (void *)LoadLibraryA("vulkan-1.dll");
    return e->lib == NULL ? NULL : (PFN_vkGetInstanceProcAddr)(void *)
           GetProcAddress((HMODULE)e->lib, "vkGetInstanceProcAddr");
#else
# ifdef __APPLE__
    static const char *const names[] = {
        "libvulkan.1.dylib",
        "/opt/homebrew/lib/libvulkan.1.dylib",
        "/usr/local/lib/libvulkan.1.dylib",
        "libMoltenVK.dylib",
        "/opt/homebrew/lib/libMoltenVK.dylib",
        "/usr/local/lib/libMoltenVK.dylib",
        "/usr/local/lib/libvulkan.dylib",
    };
# else
    static const char *const names[] = { "libvulkan.so.1", "libvulkan.so" };
# endif
    const int count = (int)(sizeof(names) / sizeof(names[0]));
    while (*index < count)
    {
        e->lib = dlopen(names[(*index)++], RTLD_NOW | RTLD_LOCAL);
        if (e->lib != NULL)
        {
            PFN_vkGetInstanceProcAddr gipa = (PFN_vkGetInstanceProcAddr)
                dlsym(e->lib, "vkGetInstanceProcAddr");
            if (gipa != NULL)
                return gipa;
            dlclose(e->lib);
            e->lib = NULL;
        }
    }
    return NULL;
#endif
}

static void reset_vulkan(engine_t *e)
{
    if (e->instance != VK_NULL_HANDLE && e->DestroyInstance != NULL)
        e->DestroyInstance(e->instance, NULL);
    e->instance = VK_NULL_HANDLE;
    e->gpu = VK_NULL_HANDLE;
    e->family = 0;
    memset(e->name, 0, sizeof(e->name));
    memset(&e->memory, 0, sizeof(e->memory));
#define CLEAR(name) e->name = NULL;
    INSTANCE_FUNCS(CLEAR)
    DEVICE_FUNCS(CLEAR)
#undef CLEAR
    if (e->lib != NULL)
    {
#ifdef _WIN32
        FreeLibrary((HMODULE)e->lib);
#else
        dlclose(e->lib);
#endif
        e->lib = NULL;
    }
}

static bool format_ok(engine_t *e, VkPhysicalDevice gpu, VkFormat format)
{
    const VkFormatFeatureFlags need = VK_FORMAT_FEATURE_STORAGE_IMAGE_BIT
        | VK_FORMAT_FEATURE_SAMPLED_IMAGE_BIT
        | VK_FORMAT_FEATURE_SAMPLED_IMAGE_FILTER_LINEAR_BIT;
    VkFormatProperties p;
    e->GetPhysicalDeviceFormatProperties(gpu, format, &p);
    return (p.optimalTilingFeatures & need) == need;
}

static VkFormat luma_format(const engine_t *e)
{
    return e->bps == 2 ? VK_FORMAT_R16_UNORM : VK_FORMAT_R8_UNORM;
}

static VkFormat chroma_format(const engine_t *e)
{
    return e->bps == 2 ? VK_FORMAT_R16G16_UNORM : VK_FORMAT_R8G8_UNORM;
}

static const char *vendor_name(uint32_t id)
{
    switch (id)
    {
        case 0x10DE: return "NVIDIA";
        case 0x1002: return "AMD";
        case 0x8086: return "Intel";
        case 0x106B: return "Apple";
        default:     return "Vulkan GPU";
    }
}

static bool open_device(engine_t *e)
{
    const char *err = "Vulkan is not installed";
    int candidate = 0;
    PFN_vkGetInstanceProcAddr gipa = NULL;
    for (;;)
    {
        gipa = load_vulkan(e, &candidate);
        if (gipa == NULL)
        {
            say(e, err);
            return false;
        }
        PFN_vkCreateInstance create =
            (PFN_vkCreateInstance)gipa(NULL, "vkCreateInstance");
        if (create == NULL)
        {
            err = "cannot start Vulkan";
            reset_vulkan(e);
#ifdef __APPLE__
            continue;
#else
            say(e, err);
            return false;
#endif
        }

        e->api_version = VK_API_VERSION_1_0;
#ifdef VK_API_VERSION_1_1
        PFN_vkEnumerateInstanceVersion enum_ver =
            (PFN_vkEnumerateInstanceVersion)gipa(NULL, "vkEnumerateInstanceVersion");
        if (enum_ver != NULL)
        {
            uint32_t ver = 0;
            if (enum_ver(&ver) == VK_SUCCESS)
            {
# ifdef VK_API_VERSION_1_3
                if (ver >= VK_API_VERSION_1_3)
                    e->api_version = VK_API_VERSION_1_3;
                else
# endif
                if (ver >= VK_API_VERSION_1_1)
                    e->api_version = VK_API_VERSION_1_1;
            }
        }
#endif
        VkApplicationInfo app = {
            .sType = VK_STRUCTURE_TYPE_APPLICATION_INFO,
            .pApplicationName = "velflow", .apiVersion = e->api_version,
        };
        VkInstanceCreateInfo ici = {
            .sType = VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO,
            .pApplicationInfo = &app,
        };
#ifdef __APPLE__
        static const char *const portability[] = { "VK_KHR_portability_enumeration" };
        ici.flags = 0x1; /* VK_INSTANCE_CREATE_ENUMERATE_PORTABILITY_BIT_KHR */
        ici.enabledExtensionCount = 1;
        ici.ppEnabledExtensionNames = portability;
        if (create(&ici, NULL, &e->instance) != VK_SUCCESS)
        {   /* MoltenVK without the loader does not need the extension */
            ici.flags = 0;
            ici.enabledExtensionCount = 0;
            e->instance = VK_NULL_HANDLE;
        }
#endif
        if (e->instance == VK_NULL_HANDLE
         && create(&ici, NULL, &e->instance) != VK_SUCCESS
         && e->api_version != VK_API_VERSION_1_0)
        {
            e->api_version = VK_API_VERSION_1_0;
            app.apiVersion = VK_API_VERSION_1_0;
            e->instance = VK_NULL_HANDLE;
        }
        if (e->instance == VK_NULL_HANDLE
         && create(&ici, NULL, &e->instance) != VK_SUCCESS)
        {
            e->instance = VK_NULL_HANDLE;
            err = "cannot start Vulkan";
            reset_vulkan(e);
#ifdef __APPLE__
            continue;
#else
            say(e, err);
            return false;
#endif
        }

        bool ok = true;
#define LOAD(name) \
        if ((e->name = (PFN_vk##name)gipa(e->instance, "vk" #name)) == NULL) \
            ok = false;
        INSTANCE_FUNCS(LOAD)
#undef LOAD
        if (!ok)
        {
            err = "cannot start Vulkan";
            reset_vulkan(e);
#ifdef __APPLE__
            continue;
#else
            say(e, err);
            return false;
#endif
        }

        VkPhysicalDevice gpus[16];
        uint32_t n = 16;
        VkResult res = e->EnumeratePhysicalDevices(e->instance, &n, gpus);
        if (res != VK_SUCCESS && res != VK_INCOMPLETE)
            n = 0;

        int best = 0;
        for (uint32_t i = 0; i < n; i++)
        {
            VkPhysicalDeviceProperties p;
            VkPhysicalDeviceFeatures f;
            e->GetPhysicalDeviceProperties(gpus[i], &p);
            e->GetPhysicalDeviceFeatures(gpus[i], &f);

            /* Software renderers are far too slow */
            int score = p.deviceType == VK_PHYSICAL_DEVICE_TYPE_DISCRETE_GPU ? 3
                      : p.deviceType == VK_PHYSICAL_DEVICE_TYPE_INTEGRATED_GPU ? 2
                      : p.deviceType == VK_PHYSICAL_DEVICE_TYPE_VIRTUAL_GPU ? 1 : 0;
            if (score <= best || !f.shaderStorageImageWriteWithoutFormat
             || !format_ok(e, gpus[i], luma_format(e))
             || !format_ok(e, gpus[i], chroma_format(e))
             || !format_ok(e, gpus[i], VK_FORMAT_R8_UNORM)
             || !format_ok(e, gpus[i], VK_FORMAT_R16G16B16A16_SFLOAT)
             || p.limits.maxImageDimension2D < (uint32_t)e->cfg.width
             || p.limits.maxImageDimension2D < (uint32_t)e->cfg.height)
                continue;

            VkQueueFamilyProperties q[16];
            uint32_t qn = 16;
            e->GetPhysicalDeviceQueueFamilyProperties(gpus[i], &qn, q);
            int family = -1;
            int ofa_family = -1;
            for (uint32_t j = 0; j < qn; j++)
            {
#ifdef VK_NV_optical_flow
                if (ofa_family < 0 && (q[j].queueFlags & VK_QUEUE_OPTICAL_FLOW_BIT_NV))
                    ofa_family = (int)j;
#endif
                if (!(q[j].queueFlags & VK_QUEUE_COMPUTE_BIT))
                    continue;
                /* A compute-only queue does not wait behind the display */
                if (family < 0 || !(q[j].queueFlags & VK_QUEUE_GRAPHICS_BIT))
                    family = (int)j;
            }
            if (family < 0)
                continue;
            best = score;
            e->gpu = gpus[i];
            e->family = (uint32_t)family;
            e->ofa_family = ofa_family >= 0 ? (uint32_t)ofa_family : UINT32_MAX;
            e->vendor_id = p.vendorID;
            memcpy(e->name, p.deviceName, sizeof(e->name));
        }
        if (best == 0)
        {
            err = "no suitable GPU found";
            reset_vulkan(e);
#ifdef __APPLE__
            continue;
#else
            say(e, err);
            return false;
#endif
        }
        break;
    }
    e->GetPhysicalDeviceMemoryProperties(e->gpu, &e->memory);

    const char *exts[4];
    uint32_t ext_count = 0;
    bool has_nv_ofa_ext = false;
    bool has_sync2_ext = false;
    uint32_t xn = 0;
    e->EnumerateDeviceExtensionProperties(e->gpu, NULL, &xn, NULL);
    VkExtensionProperties *x = calloc(xn + 1, sizeof(*x));
    if (x == NULL)
        return false;
    e->EnumerateDeviceExtensionProperties(e->gpu, NULL, &xn, x);
    for (uint32_t i = 0; i < xn; i++)
    {
        if (!strcmp(x[i].extensionName, "VK_KHR_portability_subset"))
            exts[ext_count++] = "VK_KHR_portability_subset";
#ifdef VK_NV_optical_flow
        else if (!strcmp(x[i].extensionName, VK_NV_OPTICAL_FLOW_EXTENSION_NAME))
            has_nv_ofa_ext = true;
        else if (!strcmp(x[i].extensionName, "VK_KHR_synchronization2"))
            has_sync2_ext = true;
#endif
    }
    free(x);

    const uint32_t base_ext_count = ext_count;
    bool enable_ofa = false;
#ifdef VK_NV_optical_flow
    VkPhysicalDeviceOpticalFlowFeaturesNV ofa_feat = {
        .sType = VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_OPTICAL_FLOW_FEATURES_NV,
        .opticalFlow = VK_TRUE,
    };
    bool sync2_ok = false;
# ifdef VK_API_VERSION_1_3
    sync2_ok = e->api_version >= VK_API_VERSION_1_3;
# endif
    bool deps_ok = false;
# ifdef VK_API_VERSION_1_1
    deps_ok = e->api_version >= VK_API_VERSION_1_1 && (sync2_ok || has_sync2_ext);
# endif
    if (e->cfg.interpolate && e->cfg.backend != BACKEND_VELFLOW
     && e->vendor_id == 0x10DE && has_nv_ofa_ext && deps_ok
     && e->ofa_family != UINT32_MAX)
    {
        e->fn_ofa_formats = (PFN_vkGetPhysicalDeviceOpticalFlowImageFormatsNV)
            gipa(e->instance, "vkGetPhysicalDeviceOpticalFlowImageFormatsNV");
        if (e->fn_ofa_formats != NULL)
        {
            bool in_ok = false, out_ok = false;
            VkOpticalFlowImageFormatInfoNV fi = {
                .sType = VK_STRUCTURE_TYPE_OPTICAL_FLOW_IMAGE_FORMAT_INFO_NV,
                .usage = VK_OPTICAL_FLOW_USAGE_INPUT_BIT_NV,
            };
            uint32_t fc = 0;
            if (e->fn_ofa_formats(e->gpu, &fi, &fc, NULL) == VK_SUCCESS && fc > 0)
            {
                VkOpticalFlowImageFormatPropertiesNV *fp = calloc(fc, sizeof(*fp));
                if (fp != NULL)
                {
                    for (uint32_t i = 0; i < fc; i++)
                        fp[i].sType = VK_STRUCTURE_TYPE_OPTICAL_FLOW_IMAGE_FORMAT_PROPERTIES_NV;
                    if (e->fn_ofa_formats(e->gpu, &fi, &fc, fp) == VK_SUCCESS)
                        for (uint32_t i = 0; i < fc; i++)
                            if (fp[i].format == VK_FORMAT_R8_UNORM)
                                in_ok = true;
                    free(fp);
                }
            }
            fi.usage = VK_OPTICAL_FLOW_USAGE_OUTPUT_BIT_NV;
            fc = 0;
            if (e->fn_ofa_formats(e->gpu, &fi, &fc, NULL) == VK_SUCCESS && fc > 0)
            {
                VkOpticalFlowImageFormatPropertiesNV *fp = calloc(fc, sizeof(*fp));
                if (fp != NULL)
                {
                    for (uint32_t i = 0; i < fc; i++)
                        fp[i].sType = VK_STRUCTURE_TYPE_OPTICAL_FLOW_IMAGE_FORMAT_PROPERTIES_NV;
                    if (e->fn_ofa_formats(e->gpu, &fi, &fc, fp) == VK_SUCCESS)
                        for (uint32_t i = 0; i < fc; i++)
                            if (fp[i].format == VK_FORMAT_R16G16_SINT)
                                out_ok = true;
                    free(fp);
                }
            }
            if (in_ok && out_ok)
            {
                enable_ofa = true;
                exts[ext_count++] = VK_NV_OPTICAL_FLOW_EXTENSION_NAME;
                if (!sync2_ok && has_sync2_ext)
                    exts[ext_count++] = "VK_KHR_synchronization2";
            }
        }
    }
#else
    (void)has_nv_ofa_ext;
    (void)has_sync2_ext;
#endif

    const float priority = 1.f;
    VkDeviceQueueCreateInfo qci[2];
    uint32_t qcount = 1;
    qci[0] = (VkDeviceQueueCreateInfo){
        .sType = VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO,
        .queueFamilyIndex = e->family, .queueCount = 1,
        .pQueuePriorities = &priority,
    };
    if (enable_ofa && e->ofa_family != e->family)
    {
        qci[1] = (VkDeviceQueueCreateInfo){
            .sType = VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO,
            .queueFamilyIndex = e->ofa_family, .queueCount = 1,
            .pQueuePriorities = &priority,
        };
        qcount = 2;
    }

    const VkPhysicalDeviceFeatures features = {
        .shaderStorageImageWriteWithoutFormat = VK_TRUE,
    };
    VkDeviceCreateInfo dci = {
        .sType = VK_STRUCTURE_TYPE_DEVICE_CREATE_INFO,
        .queueCreateInfoCount = qcount, .pQueueCreateInfos = qci,
        .enabledExtensionCount = ext_count, .ppEnabledExtensionNames = exts,
        .pEnabledFeatures = &features,
    };
#ifdef VK_NV_optical_flow
    if (enable_ofa)
        dci.pNext = &ofa_feat;
#endif

    VkResult dev_res = e->CreateDevice(e->gpu, &dci, NULL, &e->dev);
    if (dev_res != VK_SUCCESS && enable_ofa)
    {
        /* Retry cleanly without vendor optical flow extension */
        enable_ofa = false;
        dci.pNext = NULL;
        dci.queueCreateInfoCount = 1;
        ext_count = base_ext_count;
        dci.enabledExtensionCount = ext_count;
        e->dev = VK_NULL_HANDLE;
        dev_res = e->CreateDevice(e->gpu, &dci, NULL, &e->dev);
    }
    if (dev_res != VK_SUCCESS)
    {
        e->dev = VK_NULL_HANDLE;
        return false;
    }

#define LOAD(name) \
    if ((e->name = (PFN_vk##name)e->GetDeviceProcAddr(e->dev, "vk" #name)) == NULL) \
        return false;
    DEVICE_FUNCS(LOAD)
#undef LOAD
    e->GetDeviceQueue(e->dev, e->family, 0, &e->queue);

#ifdef VK_NV_optical_flow
    if (enable_ofa)
    {
        e->fn_ofa_create = (PFN_vkCreateOpticalFlowSessionNV)
            e->GetDeviceProcAddr(e->dev, "vkCreateOpticalFlowSessionNV");
        e->fn_ofa_destroy = (PFN_vkDestroyOpticalFlowSessionNV)
            e->GetDeviceProcAddr(e->dev, "vkDestroyOpticalFlowSessionNV");
        e->fn_ofa_bind = (PFN_vkBindOpticalFlowSessionImageNV)
            e->GetDeviceProcAddr(e->dev, "vkBindOpticalFlowSessionImageNV");
        e->fn_ofa_exec = (PFN_vkCmdOpticalFlowExecuteNV)
            e->GetDeviceProcAddr(e->dev, "vkCmdOpticalFlowExecuteNV");
        if (e->fn_ofa_create && e->fn_ofa_destroy && e->fn_ofa_bind && e->fn_ofa_exec)
        {
            e->GetDeviceQueue(e->dev, e->ofa_family, 0, &e->ofa_queue);
            e->use_nv_ofa = true;
        }
    }
#endif

    /* Resolve adaptive sharpening (AMD FidelityFX RCAS-style) */
    if (e->cfg.upscale == UPSCALE_RCAS)
        e->eff_sharpness = e->cfg.sharpness > 0.f ? e->cfg.sharpness : 0.35f;
    else if (e->cfg.upscale == UPSCALE_AUTO)
        e->eff_sharpness = e->cfg.sharpness > 0.f ? e->cfg.sharpness : 0.22f;
    else
        e->eff_sharpness = e->cfg.sharpness;
    if (e->eff_sharpness < 0.f) e->eff_sharpness = 0.f;
    if (e->eff_sharpness > 1.f) e->eff_sharpness = 1.f;

    /* Set honest backend label & log exact GPU detection result */
    const char *vname = vendor_name(e->vendor_id);
    if (e->use_nv_ofa)
        snprintf(e->backend_name, sizeof(e->backend_name),
                 "%s NV Optical Flow (VK_NV_optical_flow)%s",
                 vname, e->eff_sharpness > 0.005f ? " + RCAS" : "");
    else if (e->vendor_id == 0x1002 && e->eff_sharpness > 0.005f)
        snprintf(e->backend_name, sizeof(e->backend_name),
                 "%s FidelityFX RCAS + VelFlow v2.3", vname);
    else if (e->eff_sharpness > 0.005f)
        snprintf(e->backend_name, sizeof(e->backend_name),
                 "%s VelFlow v2.3 + RCAS", vname);
    else
        snprintf(e->backend_name, sizeof(e->backend_name),
                 "%s VelFlow v2.3", vname);

    char msg[512];
    snprintf(msg, sizeof(msg), "GPU detected: %s (%s) — backend: %s",
             e->name, vname, e->backend_name);
    say(e, msg);
    return true;
}

static int find_memory(engine_t *e, uint32_t types, VkMemoryPropertyFlags want)
{
    for (uint32_t i = 0; i < e->memory.memoryTypeCount; i++)
        if ((types >> i & 1)
         && (e->memory.memoryTypes[i].propertyFlags & want) == want)
            return i;
    return -1;
}

static bool allocate(engine_t *e, const VkMemoryRequirements *req, int type,
                     VkDeviceMemory *mem)
{
    const VkMemoryAllocateInfo ai = {
        .sType = VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO,
        .allocationSize = req->size, .memoryTypeIndex = type,
    };
    return type >= 0 && e->AllocateMemory(e->dev, &ai, NULL, mem) == VK_SUCCESS;
}

static bool make_buffer(engine_t *e, struct buffer *b, size_t size, bool readback)
{
    const VkBufferCreateInfo ci = {
        .sType = VK_STRUCTURE_TYPE_BUFFER_CREATE_INFO, .size = size,
        .usage = VK_BUFFER_USAGE_STORAGE_BUFFER_BIT,
    };
    if (e->CreateBuffer(e->dev, &ci, NULL, &b->buf) != VK_SUCCESS)
        return false;

    VkMemoryRequirements req;
    e->GetBufferMemoryRequirements(e->dev, b->buf, &req);
    const VkMemoryPropertyFlags visible = VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT;
    const VkMemoryPropertyFlags coherent = VK_MEMORY_PROPERTY_HOST_COHERENT_BIT;
    int type = -1;
    if (readback) /* reading uncached memory is extremely slow */
    {
        type = find_memory(e, req.memoryTypeBits, visible | coherent
                                        | VK_MEMORY_PROPERTY_HOST_CACHED_BIT);
        if (type < 0)
            type = find_memory(e, req.memoryTypeBits,
                               visible | VK_MEMORY_PROPERTY_HOST_CACHED_BIT);
    }
    if (type < 0)
        type = find_memory(e, req.memoryTypeBits, visible | coherent);
    if (!allocate(e, &req, type, &b->mem))
        return false;
    b->coherent = e->memory.memoryTypes[type].propertyFlags & coherent;

    void *map;
    if (e->BindBufferMemory(e->dev, b->buf, b->mem, 0) != VK_SUCCESS
     || e->MapMemory(e->dev, b->mem, 0, VK_WHOLE_SIZE, 0, &map) != VK_SUCCESS)
        return false;
    b->map = map;
    return true;
}

static bool make_volume_usage(engine_t *e, struct image *im, int w, int h, int depth,
                              VkFormat f, VkImageUsageFlags extra_usage)
{
    const VkImageCreateInfo ci = {
        .sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO,
        .imageType = depth > 1 ? VK_IMAGE_TYPE_3D : VK_IMAGE_TYPE_2D,
        .format = f, .extent = { w, h, depth },
        .mipLevels = 1, .arrayLayers = 1, .samples = VK_SAMPLE_COUNT_1_BIT,
        .tiling = VK_IMAGE_TILING_OPTIMAL,
        .usage = VK_IMAGE_USAGE_SAMPLED_BIT | VK_IMAGE_USAGE_STORAGE_BIT | extra_usage,
    };
    im->w = w;
    im->h = h;
    if (e->CreateImage(e->dev, &ci, NULL, &im->img) != VK_SUCCESS)
        return false;
    VkMemoryRequirements req;
    e->GetImageMemoryRequirements(e->dev, im->img, &req);
    int type = find_memory(e, req.memoryTypeBits,
                           VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT);
    if (type < 0)
        type = find_memory(e, req.memoryTypeBits, 0);
    if (!allocate(e, &req, type, &im->mem)
     || e->BindImageMemory(e->dev, im->img, im->mem, 0) != VK_SUCCESS)
        return false;
    const VkImageViewCreateInfo vi = {
        .sType = VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO, .image = im->img,
        .viewType = depth > 1 ? VK_IMAGE_VIEW_TYPE_3D : VK_IMAGE_VIEW_TYPE_2D,
        .format = f,
        .subresourceRange = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, 1 },
    };
    return e->CreateImageView(e->dev, &vi, NULL, &im->view) == VK_SUCCESS;
}

static bool make_volume(engine_t *e, struct image *im, int w, int h, int depth,
                        VkFormat f)
{
    return make_volume_usage(e, im, w, h, depth, f, 0);
}

static bool make_image(engine_t *e, struct image *im, int w, int h, VkFormat f)
{
    return make_volume_usage(e, im, w, h, 1, f, 0);
}

#ifdef VK_NV_optical_flow
static bool make_ofa_image(engine_t *e, struct image *im, int w, int h,
                           VkFormat f, VkOpticalFlowUsageFlagsNV ofa_usage,
                           VkImageUsageFlags img_usage)
{
    const VkOpticalFlowImageFormatInfoNV fi = {
        .sType = VK_STRUCTURE_TYPE_OPTICAL_FLOW_IMAGE_FORMAT_INFO_NV,
        .usage = ofa_usage,
    };
    const uint32_t families[2] = { e->family, e->ofa_family };
    const bool concurrent = e->ofa_family != e->family;
    const VkImageCreateInfo ci = {
        .sType = VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO,
        .pNext = &fi,
        .imageType = VK_IMAGE_TYPE_2D,
        .format = f, .extent = { w, h, 1 },
        .mipLevels = 1, .arrayLayers = 1, .samples = VK_SAMPLE_COUNT_1_BIT,
        .tiling = VK_IMAGE_TILING_OPTIMAL,
        .usage = img_usage,
        .sharingMode = concurrent ? VK_SHARING_MODE_CONCURRENT : VK_SHARING_MODE_EXCLUSIVE,
        .queueFamilyIndexCount = concurrent ? 2 : 0,
        .pQueueFamilyIndices = concurrent ? families : NULL,
    };
    im->w = w;
    im->h = h;
    if (e->CreateImage(e->dev, &ci, NULL, &im->img) != VK_SUCCESS)
        return false;
    VkMemoryRequirements req;
    e->GetImageMemoryRequirements(e->dev, im->img, &req);
    int type = find_memory(e, req.memoryTypeBits,
                           VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT);
    if (type < 0)
        type = find_memory(e, req.memoryTypeBits, 0);
    if (!allocate(e, &req, type, &im->mem)
     || e->BindImageMemory(e->dev, im->img, im->mem, 0) != VK_SUCCESS)
        return false;
    const VkImageViewCreateInfo vi = {
        .sType = VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO, .image = im->img,
        .viewType = VK_IMAGE_VIEW_TYPE_2D, .format = f,
        .subresourceRange = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, 1 },
    };
    return e->CreateImageView(e->dev, &vi, NULL, &im->view) == VK_SUCCESS;
}

static void disable_nv_ofa(engine_t *e, const char *why)
{
    if (!e->use_nv_ofa && e->ofa_session == VK_NULL_HANDLE)
        return;
    e->use_nv_ofa = false;
    if (why != NULL)
    {
        char msg[256];
        snprintf(msg, sizeof(msg), "%s — falling back to VelFlow v2.3 compute", why);
        say(e, msg);
    }
    snprintf(e->backend_name, sizeof(e->backend_name),
             "%s VelFlow v2.3%s", vendor_name(e->vendor_id),
             e->eff_sharpness > 0.005f ? " + RCAS" : "");
}
#endif

static bool make_pipeline(engine_t *e, int index, const uint32_t *code, size_t size)
{
    const VkShaderModuleCreateInfo mi = {
        .sType = VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO,
        .codeSize = size, .pCode = code,
    };
    VkShaderModule mod;
    if (e->CreateShaderModule(e->dev, &mi, NULL, &mod) != VK_SUCCESS)
        return false;
    const VkComputePipelineCreateInfo ci = {
        .sType = VK_STRUCTURE_TYPE_COMPUTE_PIPELINE_CREATE_INFO,
        .stage = {
            .sType = VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO,
            .stage = VK_SHADER_STAGE_COMPUTE_BIT, .module = mod, .pName = "main",
        },
        .layout = e->layout,
    };
    VkResult res = e->CreateComputePipelines(e->dev, VK_NULL_HANDLE, 1, &ci,
                                             NULL, &e->pipe[index]);
    e->DestroyShaderModule(e->dev, mod, NULL);
    return res == VK_SUCCESS;
}

/* Bindings: 0, 1 buffers; 2 to 6 sampled images; 8, 9 written images */
static bool make_set_sampler(engine_t *e, VkDescriptorSet *set, VkSampler sampler,
                             const struct buffer *b0, const struct buffer *b1,
                             const struct image *const in[5],
                             const struct image *w0, const struct image *w1)
{
    const VkDescriptorSetAllocateInfo ai = {
        .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO,
        .descriptorPool = e->sets, .descriptorSetCount = 1,
        .pSetLayouts = &e->set_layout,
    };
    if (e->AllocateDescriptorSets(e->dev, &ai, set) != VK_SUCCESS)
        return false;

    VkWriteDescriptorSet w[9];
    VkDescriptorBufferInfo bi[2];
    VkDescriptorImageInfo ii[7];
    const struct buffer *bufs[2] = { b0, b1 };
    const struct image *outs[2] = { w0, w1 };
    int n = 0, k = 0;

    for (int i = 0; i < 2; i++)
    {
        if (bufs[i] == NULL)
            continue;
        bi[i] = (VkDescriptorBufferInfo){ bufs[i]->buf, 0, VK_WHOLE_SIZE };
        w[n++] = (VkWriteDescriptorSet){
            .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = *set,
            .dstBinding = i, .descriptorCount = 1,
            .descriptorType = VK_DESCRIPTOR_TYPE_STORAGE_BUFFER,
            .pBufferInfo = &bi[i],
        };
    }
    for (int i = 0; i < 7; i++)
    {
        const struct image *im = i < 5 ? (in != NULL ? in[i] : NULL) : outs[i - 5];
        if (im == NULL)
            continue;
        ii[k] = (VkDescriptorImageInfo){
            i < 5 ? sampler : VK_NULL_HANDLE, im->view, VK_IMAGE_LAYOUT_GENERAL,
        };
        w[n++] = (VkWriteDescriptorSet){
            .sType = VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet = *set,
            .dstBinding = i < 5 ? 2 + i : 3 + i, .descriptorCount = 1,
            .descriptorType = i < 5 ? VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER
                                    : VK_DESCRIPTOR_TYPE_STORAGE_IMAGE,
            .pImageInfo = &ii[k++],
        };
    }
    e->UpdateDescriptorSets(e->dev, n, w, 0, NULL);
    return true;
}

static bool make_set(engine_t *e, VkDescriptorSet *set, const struct buffer *b0,
                     const struct buffer *b1, const struct image *const in[5],
                     const struct image *w0, const struct image *w1)
{
    return make_set_sampler(e, set, e->sampler, b0, b1, in, w0, w1);
}

static bool make_objects(engine_t *e)
{
    const VkSamplerCreateInfo si = {
        .sType = VK_STRUCTURE_TYPE_SAMPLER_CREATE_INFO,
        .magFilter = VK_FILTER_LINEAR, .minFilter = VK_FILTER_LINEAR,
        .addressModeU = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE,
        .addressModeV = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE,
        .addressModeW = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE,
    };
    const VkSamplerCreateInfo nsi = {
        .sType = VK_STRUCTURE_TYPE_SAMPLER_CREATE_INFO,
        .magFilter = VK_FILTER_NEAREST, .minFilter = VK_FILTER_NEAREST,
        .addressModeU = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE,
        .addressModeV = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE,
        .addressModeW = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE,
    };
    if (e->CreateSampler(e->dev, &si, NULL, &e->sampler) != VK_SUCCESS
     || e->CreateSampler(e->dev, &nsi, NULL, &e->nearest_sampler) != VK_SUCCESS)
        return false;

    VkDescriptorSetLayoutBinding b[9];
    for (int i = 0; i < 9; i++)
        b[i] = (VkDescriptorSetLayoutBinding){
            .binding = i < 7 ? i : i + 1, .descriptorCount = 1,
            .descriptorType = i < 2 ? VK_DESCRIPTOR_TYPE_STORAGE_BUFFER
                            : i < 7 ? VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER
                                    : VK_DESCRIPTOR_TYPE_STORAGE_IMAGE,
            .stageFlags = VK_SHADER_STAGE_COMPUTE_BIT,
        };
    const VkDescriptorSetLayoutCreateInfo li = {
        .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO,
        .bindingCount = 9, .pBindings = b,
    };
    if (e->CreateDescriptorSetLayout(e->dev, &li, NULL, &e->set_layout) != VK_SUCCESS)
        return false;

    const VkPushConstantRange range = { VK_SHADER_STAGE_COMPUTE_BIT, 0, 128 };
    const VkPipelineLayoutCreateInfo pi = {
        .sType = VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO,
        .setLayoutCount = 1, .pSetLayouts = &e->set_layout,
        .pushConstantRangeCount = 1, .pPushConstantRanges = &range,
    };
    if (e->CreatePipelineLayout(e->dev, &pi, NULL, &e->layout) != VK_SUCCESS)
        return false;

    if (!make_pipeline(e, P_LUT, lut_spv, sizeof(lut_spv))
     || !make_pipeline(e, P_DIRECT, direct_spv, sizeof(direct_spv))
     || !make_pipeline(e, P_IMPORT, import_spv, sizeof(import_spv))
     || !make_pipeline(e, P_WARP, warp_spv, sizeof(warp_spv)))
        return false;
    if (e->cfg.interpolate
     && (!make_pipeline(e, P_DOWN, down_spv, sizeof(down_spv))
      || !make_pipeline(e, P_SEARCH, search_spv, sizeof(search_spv))
      || !make_pipeline(e, P_MEDIAN, median_spv, sizeof(median_spv))
      || !make_pipeline(e, P_PROJECT, project_spv, sizeof(project_spv))
      || !make_pipeline(e, P_BILATERAL, bilateral_spv, sizeof(bilateral_spv))
      || !make_pipeline(e, P_NVFLOW, nvflow_spv, sizeof(nvflow_spv))))
        return false;

    enum { SETS = 68 + 8 * ENGINE_MAX_OUT };
    const VkDescriptorPoolSize ps[] = {
        { VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, SETS * 2 },
        { VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, SETS * 5 },
        { VK_DESCRIPTOR_TYPE_STORAGE_IMAGE, SETS * 2 },
    };
    const VkDescriptorPoolCreateInfo di = {
        .sType = VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO,
        .maxSets = SETS, .poolSizeCount = 3, .pPoolSizes = ps,
    };
    const VkCommandPoolCreateInfo ci = {
        .sType = VK_STRUCTURE_TYPE_COMMAND_POOL_CREATE_INFO,
        .flags = VK_COMMAND_POOL_CREATE_RESET_COMMAND_BUFFER_BIT,
        .queueFamilyIndex = e->family,
    };
    const VkFenceCreateInfo fi = { .sType = VK_STRUCTURE_TYPE_FENCE_CREATE_INFO };
    if (e->CreateDescriptorPool(e->dev, &di, NULL, &e->sets) != VK_SUCCESS
     || e->CreateCommandPool(e->dev, &ci, NULL, &e->cmds) != VK_SUCCESS
     || e->CreateFence(e->dev, &fi, NULL, &e->fence) != VK_SUCCESS)
        return false;
    const VkCommandBufferAllocateInfo ai = {
        .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO,
        .commandPool = e->cmds, .level = VK_COMMAND_BUFFER_LEVEL_PRIMARY,
        .commandBufferCount = 1,
    };
    if (e->AllocateCommandBuffers(e->dev, &ai, &e->cmd) != VK_SUCCESS)
        return false;

#ifdef VK_NV_optical_flow
    if (e->use_nv_ofa)
    {
        const VkCommandPoolCreateInfo oci = {
            .sType = VK_STRUCTURE_TYPE_COMMAND_POOL_CREATE_INFO,
            .flags = VK_COMMAND_POOL_CREATE_RESET_COMMAND_BUFFER_BIT,
            .queueFamilyIndex = e->ofa_family,
        };
        if (e->CreateCommandPool(e->dev, &oci, NULL, &e->ofa_cmds) != VK_SUCCESS
         || e->CreateFence(e->dev, &fi, NULL, &e->ofa_fence) != VK_SUCCESS)
        {
            disable_nv_ofa(e, "NV OFA command pool init failed");
        }
        else
        {
            const VkCommandBufferAllocateInfo oai = {
                .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO,
                .commandPool = e->ofa_cmds, .level = VK_COMMAND_BUFFER_LEVEL_PRIMARY,
                .commandBufferCount = 1,
            };
            if (e->AllocateCommandBuffers(e->dev, &oai, &e->ofa_cmd) != VK_SUCCESS)
                disable_nv_ofa(e, "NV OFA command buffer init failed");
        }
    }
#endif
    return true;
}

static int half(int v, int times)
{
    while (times-- > 0)
        v = (v + 1) / 2;
    return v;
}

static bool make_resources(engine_t *e)
{
    const int w = e->cfg.width, h = e->cfg.height;
    const int cw = half(w, 1), ch = half(h, 1);
    const VkFormat field_format = VK_FORMAT_R16G16B16A16_SFLOAT;

    if (!make_buffer(e, &e->in, e->frame_size, false)
     || !make_buffer(e, &e->out, e->frame_size * ENGINE_MAX_OUT, true))
        return false;

    /* The coarsest level is about 35 to 45 lines tall */
    e->levels = 2;
    while (e->levels < MAX_LEVELS && half(h < w ? h : w, e->levels) > 48)
        e->levels++;

    if (!make_volume(e, &e->lut, LUT_SIZE, LUT_SIZE, LUT_SIZE, field_format))
        return false;
    for (int s = 0; s < 2; s++)
    {
        if (!make_image(e, &e->y[s], w, h, luma_format(e))
         || !make_image(e, &e->uv[s], cw, ch, chroma_format(e)))
            return false;
        for (int k = 1; e->cfg.interpolate && k <= e->levels; k++)
        {
            const int lw = half(w, k), lh = half(h, k);
            const VkImageUsageFlags extra = (k == 1 && e->use_nv_ofa)
                ? VK_IMAGE_USAGE_TRANSFER_SRC_BIT : 0;
            if (!make_volume_usage(e, &e->pyr[s][k], lw, lh, 1, VK_FORMAT_R8_UNORM, extra)
             || !make_image(e, &e->raw[s][k], half(lw, 2), half(lh, 2), field_format)
             || !make_image(e, &e->mv[s][k], half(lw, 2), half(lh, 2), field_format))
                return false;
        }
    }

#ifdef VK_NV_optical_flow
    if (e->use_nv_ofa)
    {
        const int ow = half(w, 1), oh = half(h, 1);
        const int fw = (ow + 3) / 4, fh = (oh + 3) / 4;
        bool ok = true;
        for (int i = 0; i < 2; i++)
        {
            ok &= make_ofa_image(e, &e->ofa_in[i], ow, oh, VK_FORMAT_R8_UNORM,
                                 VK_OPTICAL_FLOW_USAGE_INPUT_BIT_NV,
                                 VK_IMAGE_USAGE_SAMPLED_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT);
            ok &= make_ofa_image(e, &e->ofa_flow[i], fw, fh, VK_FORMAT_R16G16_SINT,
                                 VK_OPTICAL_FLOW_USAGE_OUTPUT_BIT_NV,
                                 VK_IMAGE_USAGE_SAMPLED_BIT);
        }
        if (ok)
        {
            const VkOpticalFlowSessionCreateInfoNV sci = {
                .sType = VK_STRUCTURE_TYPE_OPTICAL_FLOW_SESSION_CREATE_INFO_NV,
                .width = (uint32_t)ow,
                .height = (uint32_t)oh,
                .imageFormat = VK_FORMAT_R8_UNORM,
                .flowVectorFormat = VK_FORMAT_R16G16_SINT,
                .outputGridSize = VK_OPTICAL_FLOW_GRID_SIZE_4X4_BIT_NV,
                .performanceLevel = VK_OPTICAL_FLOW_PERFORMANCE_LEVEL_MEDIUM_NV,
                .flags = VK_OPTICAL_FLOW_SESSION_CREATE_BOTH_DIRECTIONS_BIT_NV,
            };
            if (e->fn_ofa_create(e->dev, &sci, NULL, &e->ofa_session) != VK_SUCCESS)
            {
                e->ofa_session = VK_NULL_HANDLE;
                disable_nv_ofa(e, "NV OFA session create failed");
            }
        }
        else
            disable_nv_ofa(e, "NV OFA image alloc failed");
    }
#endif

    /* Always present, as the warp shader refers to it */
    if (!make_image(e, &e->field[0], half(w, 3), half(h, 3), field_format))
        return false;
    for (int i = 0; e->cfg.interpolate && i < ENGINE_MAX_OUT; i++)
    {
        if (!make_image(e, &e->field_raw[i], half(w, 3), half(h, 3), field_format)
         || (i > 0 && !make_image(e, &e->field[i], half(w, 3), half(h, 3), field_format)))
            return false;
    }

#undef IN
#define IN(...) (const struct image *const [5]){ __VA_ARGS__ }
    for (int s = 0; s < 2; s++)
    {
        const int p = !s;
        if (!make_set(e, &e->s_import[s], &e->in, &e->out, IN(&e->lut),
                      &e->y[s], &e->uv[s]))
            return false;
        for (int i = 0; i < ENGINE_MAX_OUT; i++)
            if (!make_set(e, &e->s_warp[s][i], NULL, &e->out,
                          IN(&e->y[p], &e->y[s], &e->uv[p], &e->uv[s],
                             e->cfg.interpolate ? &e->field[i] : &e->field[0]),
                          NULL, NULL))
                return false;
        if (!e->cfg.interpolate)
            continue;
        for (int k = 1; k <= e->levels; k++)
        {
            if (!make_set(e, &e->s_down[s][k], NULL, NULL,
                          IN(k == 1 ? &e->y[s] : &e->pyr[s][k - 1]),
                          &e->pyr[s][k], NULL)
             || !make_set(e, &e->s_median[s][k], NULL, NULL,
                          IN(&e->raw[s][k]), &e->mv[s][k], NULL))
                return false;
            for (int d = 0; d < 2; d++)
                if (!make_set(e, &e->s_search[s][d][k], NULL, NULL,
                              IN(&e->pyr[d ? s : p][k], &e->pyr[d ? p : s][k],
                                 &e->mv[d][k < e->levels ? k + 1 : k]),
                              &e->raw[d][k], NULL))
                    return false;
        }
        if (e->use_nv_ofa && !make_set_sampler(e, &e->s_nvflow[s], e->nearest_sampler,
                                               NULL, NULL, IN(&e->ofa_flow[s]),
                                               &e->mv[s][1], NULL))
            return false;
        for (int i = 0; i < ENGINE_MAX_OUT; i++)
            if (!make_set(e, &e->s_project[s][i], NULL, NULL,
                          IN(&e->pyr[p][1], &e->pyr[s][1], &e->mv[0][1], &e->mv[1][1]),
                          &e->field_raw[i], NULL)
             || !make_set(e, &e->s_field[s][i], NULL, NULL,
                          IN(&e->field_raw[i], &e->pyr[p][1], &e->pyr[s][1]),
                          &e->field[i], NULL))
                return false;
    }
    if (!make_set(e, &e->s_lut, NULL, NULL, NULL, &e->lut, NULL))
        return false;
    return true;
#undef IN
}

engine_t *engine_new(const struct engine_config *cfg)
{
    if (cfg->width < 64 || cfg->height < 64 || cfg->bits < 8 || cfg->bits > 16)
        return NULL;
    engine_t *e = calloc(1, sizeof(*e));
    if (e == NULL)
        return NULL;
    e->cfg = *cfg;
    e->fresh = true;
    e->bps = cfg->bits > 8 ? 2 : 1;
    e->planes = cfg->semiplanar ? 2 : 3;

    const int cw = half(cfg->width, 1), ch = half(cfg->height, 1);
    for (int i = 0; i < e->planes; i++)
    {
        e->row[i] = (i == 0 ? cfg->width : cfg->semiplanar ? cw * 2 : cw) * e->bps;
        e->lines[i] = i == 0 ? cfg->height : ch;
        e->stride[i] = (e->row[i] + 63) & ~63;
        e->offset[i] = e->frame_size;
        e->frame_size += (size_t)e->stride[i] * e->lines[i];
    }

    if (cfg->interpolate && cfg->backend != BACKEND_VELFLOW)
    {
        e->fruc = nvfruc_new(cfg, cfg->backend == BACKEND_NVFRUC);
        if (e->fruc != NULL)
            return e;
    }

    if (!open_device(e) || !make_objects(e) || !make_resources(e))
    {
        engine_delete(e);
        return NULL;
    }
    return e;
}

static void free_image(engine_t *e, struct image *im)
{
    if (im->view) e->DestroyImageView(e->dev, im->view, NULL);
    if (im->img)  e->DestroyImage(e->dev, im->img, NULL);
    if (im->mem)  e->FreeMemory(e->dev, im->mem, NULL);
}

static void free_buffer(engine_t *e, struct buffer *b)
{
    if (b->buf) e->DestroyBuffer(e->dev, b->buf, NULL);
    if (b->mem) e->FreeMemory(e->dev, b->mem, NULL);
}

void engine_delete(engine_t *e)
{
    if (e == NULL)
        return;
    nvfruc_delete(e->fruc);
    e->fruc = NULL;
    /* QueueSubmit is loaded last, so everything else is usable if it is set */
    if (e->dev && e->QueueSubmit)
    {
        e->DeviceWaitIdle(e->dev);
#ifdef VK_NV_optical_flow
        if (e->ofa_session && e->fn_ofa_destroy)
            e->fn_ofa_destroy(e->dev, e->ofa_session, NULL);
#endif
        for (int s = 0; s < 2; s++)
        {
            free_image(e, &e->ofa_in[s]);
            free_image(e, &e->ofa_flow[s]);
            free_image(e, &e->y[s]);
            free_image(e, &e->uv[s]);
            for (int k = 0; k <= MAX_LEVELS; k++)
            {
                free_image(e, &e->pyr[s][k]);
                free_image(e, &e->raw[s][k]);
                free_image(e, &e->mv[s][k]);
            }
        }
        free_image(e, &e->lut);
        for (int i = 0; i < ENGINE_MAX_OUT; i++)
        {
            free_image(e, &e->field_raw[i]);
            free_image(e, &e->field[i]);
        }
        free_buffer(e, &e->in);
        free_buffer(e, &e->out);
        for (int i = 0; i < P_COUNT; i++)
            if (e->pipe[i]) e->DestroyPipeline(e->dev, e->pipe[i], NULL);
#ifdef ENGINE_PROFILE
        if (e->queries)    e->DestroyQueryPool(e->dev, e->queries, NULL);
#endif
        if (e->ofa_fence)       e->DestroyFence(e->dev, e->ofa_fence, NULL);
        if (e->ofa_cmds)        e->DestroyCommandPool(e->dev, e->ofa_cmds, NULL);
        if (e->fence)           e->DestroyFence(e->dev, e->fence, NULL);
        if (e->cmds)            e->DestroyCommandPool(e->dev, e->cmds, NULL);
        if (e->sets)            e->DestroyDescriptorPool(e->dev, e->sets, NULL);
        if (e->layout)          e->DestroyPipelineLayout(e->dev, e->layout, NULL);
        if (e->set_layout)      e->DestroyDescriptorSetLayout(e->dev, e->set_layout, NULL);
        if (e->nearest_sampler) e->DestroySampler(e->dev, e->nearest_sampler, NULL);
        if (e->sampler)         e->DestroySampler(e->dev, e->sampler, NULL);
    }
    if (e->dev && e->DestroyDevice)
        e->DestroyDevice(e->dev, NULL);
    if (e->instance && e->DestroyInstance)
        e->DestroyInstance(e->instance, NULL);
    if (e->lib != NULL)
#ifdef _WIN32
        FreeLibrary((HMODULE)e->lib);
#else
        dlclose(e->lib);
#endif
    free(e);
}

static void barrier(engine_t *e, VkPipelineStageFlags to, VkAccessFlags access)
{
    const VkMemoryBarrier mb = {
        .sType = VK_STRUCTURE_TYPE_MEMORY_BARRIER,
        .srcAccessMask = VK_ACCESS_SHADER_WRITE_BIT, .dstAccessMask = access,
    };
    e->CmdPipelineBarrier(e->cmd, VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT, to, 0,
                          1, &mb, 0, NULL, 0, NULL);
}

static void sync_shaders(engine_t *e)
{
    barrier(e, VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT,
            VK_ACCESS_SHADER_READ_BIT | VK_ACCESS_SHADER_WRITE_BIT);
}

/* Covers w x h invocations with groups of gw x 8 */
static void run3(engine_t *e, int pipe, VkDescriptorSet set, const void *pc,
                 size_t pc_size, int w, int h, int depth, int gw)
{
    e->CmdBindPipeline(e->cmd, VK_PIPELINE_BIND_POINT_COMPUTE, e->pipe[pipe]);
    e->CmdBindDescriptorSets(e->cmd, VK_PIPELINE_BIND_POINT_COMPUTE, e->layout,
                             0, 1, &set, 0, NULL);
    if (pc_size > 0)
        e->CmdPushConstants(e->cmd, e->layout, VK_SHADER_STAGE_COMPUTE_BIT, 0,
                            pc_size, pc);
    e->CmdDispatch(e->cmd, (w + gw - 1) / gw, (h + 7) / 8, depth);
#ifdef ENGINE_PROFILE
    sync_shaders(e); /* keeps stages apart, so totals are slightly high */
    e->kind[++e->marks] = pipe;
    e->CmdWriteTimestamp(e->cmd, VK_PIPELINE_STAGE_BOTTOM_OF_PIPE_BIT,
                         e->queries, e->marks);
#endif
}

static void run(engine_t *e, int pipe, VkDescriptorSet set, const void *pc,
                size_t pc_size, int w, int h, int gw)
{
    run3(e, pipe, set, pc, pc_size, w, h, 1, gw);
}

#ifdef ENGINE_PROFILE
static void profile_begin(engine_t *e)
{
    if (!e->queries)
    {
        const VkQueryPoolCreateInfo ci = {
            .sType = VK_STRUCTURE_TYPE_QUERY_POOL_CREATE_INFO,
            .queryType = VK_QUERY_TYPE_TIMESTAMP, .queryCount = 256,
        };
        e->CreateQueryPool(e->dev, &ci, NULL, &e->queries);
    }
    e->marks = 0;
    e->CmdResetQueryPool(e->cmd, e->queries, 0, 256);
    e->CmdWriteTimestamp(e->cmd, VK_PIPELINE_STAGE_TOP_OF_PIPE_BIT, e->queries, 0);
}

static void profile_end(engine_t *e)
{
    static const char *const names[] = { "lut", "direct", "import", "down", "search",
                                         "median", "project", "bilateral", "nvflow", "warp" };
    uint64_t t[256];
    VkPhysicalDeviceProperties p;
    e->GetPhysicalDeviceProperties(e->gpu, &p);
    e->GetQueryPoolResults(e->dev, e->queries, 0, e->marks + 1, sizeof(t), t, 8,
                           VK_QUERY_RESULT_64_BIT | VK_QUERY_RESULT_WAIT_BIT);
    for (int i = 1; i <= e->marks; i++)
        e->spent[e->kind[i]] += (t[i] - t[i - 1]) * p.limits.timestampPeriod / 1e6;
    if (++e->calls % 100 == 0)
    {
        for (int i = 0; i < P_COUNT; i++)
            fprintf(stderr, "%s %.2f  ", names[i], e->spent[i] / 100);
        fprintf(stderr, "ms\n");
        memset(e->spent, 0, sizeof(e->spent));
    }
}
#endif

static void init_layouts(engine_t *e)
{
    VkImageMemoryBarrier b[2 * (2 + 3 * (MAX_LEVELS + 1)) + 1 + 2 * ENGINE_MAX_OUT + 4];
    const struct image *all[sizeof(b) / sizeof(b[0])];
    int n = 0;
    for (int s = 0; s < 2; s++)
    {
        all[n++] = &e->ofa_in[s];
        all[n++] = &e->ofa_flow[s];
        all[n++] = &e->y[s];
        all[n++] = &e->uv[s];
        for (int k = 0; k <= MAX_LEVELS; k++)
        {
            all[n++] = &e->pyr[s][k];
            all[n++] = &e->raw[s][k];
            all[n++] = &e->mv[s][k];
        }
    }
    all[n++] = &e->lut;
    for (int i = 0; i < ENGINE_MAX_OUT; i++)
    {
        all[n++] = &e->field_raw[i];
        all[n++] = &e->field[i];
    }

    int m = 0;
    for (int i = 0; i < n; i++)
        if (all[i]->img)
            b[m++] = (VkImageMemoryBarrier){
                .sType = VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER,
                .dstAccessMask = VK_ACCESS_SHADER_READ_BIT | VK_ACCESS_SHADER_WRITE_BIT
                               | VK_ACCESS_TRANSFER_READ_BIT | VK_ACCESS_TRANSFER_WRITE_BIT,
                .oldLayout = VK_IMAGE_LAYOUT_UNDEFINED,
                .newLayout = VK_IMAGE_LAYOUT_GENERAL,
                .srcQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED,
                .dstQueueFamilyIndex = VK_QUEUE_FAMILY_IGNORED,
                .image = all[i]->img,
                .subresourceRange = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, 1 },
            };
    e->CmdPipelineBarrier(e->cmd, VK_PIPELINE_STAGE_TOP_OF_PIPE_BIT,
                          VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT | VK_PIPELINE_STAGE_TRANSFER_BIT,
                          0, 0, NULL, 0, NULL, m, b);
}

static void set_matrix(float k[2], enum engine_matrix m)
{
    k[0] = m == MATRIX_601 ? 0.299f : m == MATRIX_2020 ? 0.2627f : 0.2126f;
    k[1] = m == MATRIX_601 ? 0.114f : m == MATRIX_2020 ? 0.0593f : 0.0722f;
}

/* Signal level of the source's peak: the colour table ends there */
static float table_top(const struct engine_config *c)
{
    if (c->color != COLOR_PQ)
        return 1.f;
    const double p = pow(c->peak / c->exposure / 10000, 0.1593017578125);
    const double v = pow((0.8359375 + 18.8515625 * p) / (1 + 18.6875 * p), 78.84375);
    return v < 1 ? v : 1;
}

static void record_lut(engine_t *e)
{
    const struct engine_config *c = &e->cfg;
    const struct lut_pc pc = {
        .mode = c->color, .peak = c->peak, .target = c->target,
        .exposure = c->exposure, .contrast = c->contrast,
        .saturation = c->saturation, .shadows = c->shadows, .look = c->look,
        .top = table_top(c),
    };
    run3(e, P_LUT, e->s_lut, &pc, sizeof(pc), LUT_SIZE, LUT_SIZE, LUT_SIZE, 8);
    sync_shaders(e);
}

/* Colour-only video goes straight to each of the outputs */
static void record_import(engine_t *e, int direct_outputs)
{
    const struct engine_config *c = &e->cfg;
    struct import_pc pc = {
        .size = { c->width, c->height },
        .pitch = { e->stride[0], e->stride[1] },
        .chroma = { e->offset[1], e->offset[2] },
        .wide = e->bps == 2, .shift = c->shift, .semiplanar = c->semiplanar,
        .maxcode = (1 << c->bits) - 1, .color = c->color != COLOR_COPY,
        .to8 = (float)((1 << c->bits) - 1) / (1 << (c->bits - 8)),
        .fullrange = c->full_range, .top = table_top(c),
    };
    set_matrix(pc.src, c->src_matrix);
    set_matrix(pc.dst, c->dst_matrix);
    for (int i = 0; i < direct_outputs; i++)
    {
        pc.base = e->frame_size * i;
        run(e, P_DIRECT, e->s_import[e->slot], &pc, sizeof(pc),
            half(c->width, 3), half(c->height, 1), 8);
    }
    if (direct_outputs > 0)
        return;
    run(e, P_IMPORT, e->s_import[e->slot], &pc, sizeof(pc),
        half(c->width, 1), half(c->height, 1), 8);
    sync_shaders(e);

    for (int k = 1; c->interpolate && k <= e->levels; k++)
    {
        const struct image *im = &e->pyr[e->slot][k];
        run(e, P_DOWN, e->s_down[e->slot][k], NULL, 0, im->w, im->h, 8);
        sync_shaders(e);
    }

    if (e->use_nv_ofa && c->interpolate && e->ofa_in[e->slot].img)
    {
        const VkMemoryBarrier to_xfer = {
            .sType = VK_STRUCTURE_TYPE_MEMORY_BARRIER,
            .srcAccessMask = VK_ACCESS_SHADER_WRITE_BIT,
            .dstAccessMask = VK_ACCESS_TRANSFER_READ_BIT | VK_ACCESS_TRANSFER_WRITE_BIT,
        };
        e->CmdPipelineBarrier(e->cmd, VK_PIPELINE_STAGE_COMPUTE_SHADER_BIT,
                              VK_PIPELINE_STAGE_TRANSFER_BIT, 0,
                              1, &to_xfer, 0, NULL, 0, NULL);
        const struct image *src = &e->pyr[e->slot][1];
        const VkImageCopy copy = {
            .srcSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 },
            .dstSubresource = { VK_IMAGE_ASPECT_COLOR_BIT, 0, 0, 1 },
            .extent = { (uint32_t)src->w, (uint32_t)src->h, 1 },
        };
        e->CmdCopyImage(e->cmd, src->img, VK_IMAGE_LAYOUT_GENERAL,
                        e->ofa_in[e->slot].img, VK_IMAGE_LAYOUT_GENERAL,
                        1, &copy);
        const VkMemoryBarrier from_xfer = {
            .sType = VK_STRUCTURE_TYPE_MEMORY_BARRIER,
            .srcAccessMask = VK_ACCESS_TRANSFER_WRITE_BIT,
            .dstAccessMask = VK_ACCESS_MEMORY_READ_BIT,
        };
        e->CmdPipelineBarrier(e->cmd, VK_PIPELINE_STAGE_TRANSFER_BIT,
                              VK_PIPELINE_STAGE_ALL_COMMANDS_BIT, 0,
                              1, &from_xfer, 0, NULL, 0, NULL);
    }
}

static bool run_nv_ofa(engine_t *e, bool reset_hints)
{
#ifdef VK_NV_optical_flow
    if (!e->use_nv_ofa || e->ofa_session == VK_NULL_HANDLE)
        return false;
    const int p = !e->slot, s = e->slot;
    if (e->fn_ofa_bind(e->dev, e->ofa_session,
                       VK_OPTICAL_FLOW_SESSION_BINDING_POINT_INPUT_NV,
                       e->ofa_in[p].view, VK_IMAGE_LAYOUT_GENERAL) != VK_SUCCESS
     || e->fn_ofa_bind(e->dev, e->ofa_session,
                       VK_OPTICAL_FLOW_SESSION_BINDING_POINT_REFERENCE_NV,
                       e->ofa_in[s].view, VK_IMAGE_LAYOUT_GENERAL) != VK_SUCCESS
     || e->fn_ofa_bind(e->dev, e->ofa_session,
                       VK_OPTICAL_FLOW_SESSION_BINDING_POINT_FLOW_VECTOR_NV,
                       e->ofa_flow[0].view, VK_IMAGE_LAYOUT_GENERAL) != VK_SUCCESS
     || e->fn_ofa_bind(e->dev, e->ofa_session,
                       VK_OPTICAL_FLOW_SESSION_BINDING_POINT_BACKWARD_FLOW_VECTOR_NV,
                       e->ofa_flow[1].view, VK_IMAGE_LAYOUT_GENERAL) != VK_SUCCESS)
    {
        disable_nv_ofa(e, "NV OFA image bind failed");
        return false;
    }

    const VkCommandBufferBeginInfo bi = {
        .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO,
        .flags = VK_COMMAND_BUFFER_USAGE_ONE_TIME_SUBMIT_BIT,
    };
    if (e->BeginCommandBuffer(e->ofa_cmd, &bi) != VK_SUCCESS)
    {
        disable_nv_ofa(e, "NV OFA command begin failed");
        return false;
    }
    const VkOpticalFlowExecuteInfoNV ei = {
        .sType = VK_STRUCTURE_TYPE_OPTICAL_FLOW_EXECUTE_INFO_NV,
        .flags = reset_hints ? VK_OPTICAL_FLOW_EXECUTE_DISABLE_TEMPORAL_HINTS_BIT_NV : 0,
    };
    e->fn_ofa_exec(e->ofa_cmd, e->ofa_session, &ei);
    if (e->EndCommandBuffer(e->ofa_cmd) != VK_SUCCESS)
    {
        disable_nv_ofa(e, "NV OFA command end failed");
        return false;
    }
    const VkSubmitInfo si = {
        .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO,
        .commandBufferCount = 1, .pCommandBuffers = &e->ofa_cmd,
    };
    if (e->QueueSubmit(e->ofa_queue, 1, &si, e->ofa_fence) != VK_SUCCESS)
    {
        disable_nv_ofa(e, "NV OFA submit failed");
        return false;
    }
    if (e->WaitForFences(e->dev, 1, &e->ofa_fence, VK_TRUE, TIMEOUT_NS) != VK_SUCCESS)
    {
        disable_nv_ofa(e, "NV OFA execution timed out");
        return false;
    }
    e->ResetFences(e->dev, 1, &e->ofa_fence);
    return true;
#else
    (void)e;
    (void)reset_hints;
    return false;
#endif
}

static void record_nvflow(engine_t *e)
{
    /* Converts half-size S10.5 vectors to full-size pixels: (raw / 32.0) * 2.0 */
    const float scale = 2.0f / 32.0f;
    for (int d = 0; d < 2; d++)
        run(e, P_NVFLOW, e->s_nvflow[d], &scale, sizeof(scale),
            e->mv[d][1].w, e->mv[d][1].h, 8);
    sync_shaders(e);
}

static void record_search(engine_t *e)
{
    const float lambda = e->cfg.drawn ? 0.005f : 0.003f;
    for (int k = e->levels; k >= 1; k--)
    {
        const struct search_pc pc = {
            .scale = 1 << k, .coarsest = k == e->levels, .radius = 4,
            .lambda = lambda,
        };
        const int w = e->raw[0][k].w, h = e->raw[0][k].h;
        for (int d = 0; d < 2; d++)
            run(e, P_SEARCH, e->s_search[e->slot][d][k], &pc, sizeof(pc), w, h, 8);
        sync_shaders(e);
        for (int d = 0; d < 2; d++)
            run(e, P_MEDIAN, e->s_median[d][k], NULL, 0, w, h, 8);
        sync_shaders(e);
    }
}

static void record_outputs(engine_t *e, int count, const float *times)
{
    const struct engine_config *c = &e->cfg;
    bool any_interp = false;

    for (int n = 0; n < count; n++)
    {
        if (times[n] >= 1.f)
            continue;
        any_interp = true;
        const struct project_pc ppc = { .t = times[n], .drawn = c->drawn };
        run(e, P_PROJECT, e->s_project[e->slot][n], &ppc, sizeof(ppc),
            e->field[n].w, e->field[n].h, 8);
    }
    if (any_interp)
    {
        sync_shaders(e);
        for (int n = 0; n < count; n++)
        {
            if (times[n] >= 1.f)
                continue;
            const struct project_pc ppc = { .t = times[n], .drawn = c->drawn };
            run(e, P_BILATERAL, e->s_field[e->slot][n], &ppc, sizeof(ppc),
                e->field[n].w, e->field[n].h, 8);
        }
        sync_shaders(e);
    }
    for (int n = 0; n < count; n++)
    {
        const bool copy = times[n] >= 1.f;
        const size_t base = e->frame_size * (size_t)n;
        for (int i = 0; i < 2; i++)
        {
            struct warp_pc pc = {
                .size = { half(c->width, i), half(c->height, i) },
                .offset = { (int32_t)((base + e->offset[i]) / 4),
                            (int32_t)((base + e->offset[2]) / 4) },
                .pitch = e->stride[i] / 4, .chroma = i, .semiplanar = c->semiplanar,
                .wide = e->bps == 2, .shift = c->shift,
                .maxcode = (1 << c->bits) - 1, .t = times[n], .copy = copy,
                .fast = e->fast, .drawn = e->cfg.drawn,
                .blend = c->flow_blend, .sharpness = e->eff_sharpness,
            };
            run(e, P_WARP, e->s_warp[e->slot][n], &pc, sizeof(pc),
                half(pc.size[0], 2), pc.size[1], 16);
        }
    }
}

static void copy_rows(uint8_t *dst, int dst_pitch, const uint8_t *src,
                      int src_pitch, int row, int lines)
{
    if (dst_pitch == src_pitch && dst_pitch == row)
    {
        memcpy(dst, src, (size_t)row * lines);
        return;
    }
    for (int y = 0; y < lines; y++)
        memcpy(dst + (size_t)y * dst_pitch, src + (size_t)y * src_pitch, row);
}

static bool submit_and_wait(engine_t *e)
{
    if (e->EndCommandBuffer(e->cmd) != VK_SUCCESS)
        return false;
    const VkSubmitInfo si = {
        .sType = VK_STRUCTURE_TYPE_SUBMIT_INFO,
        .commandBufferCount = 1, .pCommandBuffers = &e->cmd,
    };
    if (e->QueueSubmit(e->queue, 1, &si, e->fence) != VK_SUCCESS)
        return false;
    e->pending = true;
    if (e->WaitForFences(e->dev, 1, &e->fence, VK_TRUE, TIMEOUT_NS) != VK_SUCCESS)
        return false;
    e->pending = false;
    e->ResetFences(e->dev, 1, &e->fence);
    return true;
}

bool engine_process(engine_t *e, const struct engine_frame *in, int count,
                    const float *times, const struct engine_frame *out)
{
    const double start = now_ms();

    if (e->fruc != NULL)
    {
        if (nvfruc_process(e->fruc, in, count, times, out))
            return true;
        nvfruc_delete(e->fruc);
        e->fruc = NULL;
        say(e, "NvOFFRUC failed at runtime — falling back to Vulkan");
        if (!open_device(e) || !make_objects(e) || !make_resources(e))
            return false;
        e->fresh = true;
        e->pushed = 0;
        e->searched = false;
        if (in == NULL)
            return false;
    }

    if (count > ENGINE_MAX_OUT || e->pending)
        return false;

    for (int i = 0; in != NULL && i < e->planes; i++)
        copy_rows(e->in.map + e->offset[i], e->stride[i], in->plane[i],
                  in->pitch[i], e->row[i], e->lines[i]);
    if (in != NULL)
    {
        e->slot = !e->slot;
        e->searched = false;
        if (e->pushed < 2)
            e->pushed++;
    }
    else if (e->pushed == 0)
        return false;

    const VkCommandBufferBeginInfo bi = {
        .sType = VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO,
        .flags = VK_COMMAND_BUFFER_USAGE_ONE_TIME_SUBMIT_BIT,
    };
    if (e->BeginCommandBuffer(e->cmd, &bi) != VK_SUCCESS)
        return false;
    if (e->fresh)
        init_layouts(e);
#ifdef ENGINE_PROFILE
    profile_begin(e);
#endif
    if (e->fresh && e->cfg.color != COLOR_COPY)
        record_lut(e);
    const bool direct = in != NULL && !e->cfg.interpolate
                     && e->cfg.color != COLOR_COPY;
    if (in != NULL)
        record_import(e, direct ? count : 0);

    bool moving = false;
    float t[ENGINE_MAX_OUT];
    for (int i = 0; i < count; i++)
    {
        t[i] = e->pushed == 2 && e->cfg.interpolate ? times[i] : 1.f;
        moving |= t[i] < 1.f;
    }
    if (moving && !e->searched)
    {
        if (e->use_nv_ofa)
        {
            /* Finish import + pyramid + copy to ofa_in, run hardware OFA queue,
             * then convert S10.5 flow and warp in a fresh compute submission. */
            if (!submit_and_wait(e))
                return false;
            const bool reset_hints = e->fresh || e->pushed <= 2;
            e->fresh = false;
            const bool ofa_ok = run_nv_ofa(e, reset_hints);
            if (e->BeginCommandBuffer(e->cmd, &bi) != VK_SUCCESS)
                return false;
#ifdef ENGINE_PROFILE
            profile_begin(e);
#endif
            if (ofa_ok)
                record_nvflow(e);
            else
                record_search(e);
        }
        else
            record_search(e);
        e->searched = true;
    }
    if (count > 0 && !direct)
        record_outputs(e, count, t);
    if (count > 0)
        barrier(e, VK_PIPELINE_STAGE_HOST_BIT, VK_ACCESS_HOST_READ_BIT);

    if (!submit_and_wait(e))
        return false;
    e->fresh = false;
#ifdef ENGINE_PROFILE
    profile_end(e);
#endif

    if (count > 0 && !e->out.coherent)
    {
        const VkMappedMemoryRange r = {
            .sType = VK_STRUCTURE_TYPE_MAPPED_MEMORY_RANGE,
            .memory = e->out.mem, .size = VK_WHOLE_SIZE,
        };
        e->InvalidateMappedMemoryRanges(e->dev, 1, &r);
    }
    for (int n = 0; n < count; n++)
        for (int i = 0; i < e->planes; i++)
            copy_rows(out[n].plane[i], out[n].pitch[i],
                      e->out.map + e->frame_size * n + e->offset[i],
                      e->stride[i], e->row[i], e->lines[i]);

    e->last_ms = now_ms() - start;
    return true;
}

void engine_set_fast(engine_t *e, bool fast) { e->fast = fast; }
double engine_last_ms(const engine_t *e) { return e->fruc ? nvfruc_last_ms(e->fruc) : e->last_ms; }
const char *engine_device(const engine_t *e) { return e->fruc ? nvfruc_device(e->fruc) : e->name; }
const char *engine_backend(const engine_t *e) { return e->fruc ? nvfruc_backend(e->fruc) : e->backend_name; }
