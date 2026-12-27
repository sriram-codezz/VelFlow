/* Optional runtime loader for NVIDIA NvOFFRUC (Optical Flow SDK 4.x/5.x).
 * Uses only clean-room ABI structs verified against the public binary layout
 * (x86_64 GCC/MSVC). Never bundles or links proprietary NVIDIA binaries.
 * SPDX-License-Identifier: LGPL-2.1-or-later */
#if !defined(_WIN32) && !defined(_GNU_SOURCE)
# define _GNU_SOURCE
#endif

#include "nvfruc.h"

#include <stddef.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#if defined(_WIN32)
# ifndef WIN32_LEAN_AND_MEAN
#  define WIN32_LEAN_AND_MEAN
# endif
# include <windows.h>
#else
# include <dirent.h>
# include <dlfcn.h>
#endif

static void log_msg(const struct engine_config *cfg, const char *msg)
{
    if (cfg->log != NULL)
        cfg->log(cfg->opaque, msg);
}

#if (defined(__x86_64__) || defined(_M_X64)) && !defined(__APPLE__)
# define NVFRUC_SUPPORTED_ARCH 1
#else
# define NVFRUC_SUPPORTED_ARCH 0
#endif

#if NVFRUC_SUPPORTED_ARCH

/* --- CUDA Driver API minimal ABI (libcuda.so.1 / nvcuda.dll) --- */
typedef int CUresult;
typedef int CUdevice;
typedef void *CUcontext;
typedef uint64_t CUdeviceptr;

enum {
    CUDA_SUCCESS = 0,
    CU_MEMORYTYPE_HOST = 1,
    CU_MEMORYTYPE_DEVICE = 2,
};

typedef struct {
    size_t srcXInBytes;
    size_t srcY;
    int32_t srcMemoryType;
    const void *srcHost;
    CUdeviceptr srcDevice;
    void *srcArray;
    size_t srcPitch;
    size_t dstXInBytes;
    size_t dstY;
    int32_t dstMemoryType;
    void *dstHost;
    CUdeviceptr dstDevice;
    void *dstArray;
    size_t dstPitch;
    size_t WidthInBytes;
    size_t Height;
} vf_cuda_memcpy2d;

/* --- NvOFFRUC minimal ABI (x86_64 GCC/MSVC) --- */
enum {
    VF_FRUC_RES_CUDA = 0,
    VF_FRUC_FMT_NV12 = 0,
    VF_FRUC_CUDA_DEV_PTR = 0,
    VF_FRUC_MAX_RESOURCES = 10,
};

typedef struct {
    uint32_t uiWidth;
    uint32_t uiHeight;
    void *pDevice;
    int32_t eResourceType;
    int32_t eSurfaceFormat;
    int32_t eCUDAResourceType;
    uint32_t uiReserved[32];
} vf_fruc_create_param;

typedef struct {
    void *pFrame;
    double nTimeStamp;
    size_t nCuSurfacePitch;
    bool *bHasFrameRepetitionOccurred;
    uint32_t uiReserved[32];
} vf_fruc_frame_data;

typedef struct {
    vf_fruc_frame_data stFrameDataInput;
    uint32_t flags; /* bit 0: bSkipWarp */
    uint64_t uSyncWait[2];
    uint32_t uiReserved[32];
} vf_fruc_process_in;

typedef struct {
    vf_fruc_frame_data stFrameDataOutput;
    uint64_t uSyncSignal[2];
    uint32_t uiReserved[32];
} vf_fruc_process_out;

typedef struct {
    void *pArrResource[VF_FRUC_MAX_RESOURCES];
    void *pD3D11FenceObj;
    uint32_t uiCount;
} vf_fruc_register_param;

typedef struct {
    void *pArrResource[VF_FRUC_MAX_RESOURCES];
    uint32_t uiCount;
} vf_fruc_unregister_param;

_Static_assert(sizeof(vf_cuda_memcpy2d) == 128, "CUDA_MEMCPY2D size mismatch");
_Static_assert(sizeof(vf_fruc_create_param) == 160, "NvOFFRUC_CREATE_PARAM size mismatch");
_Static_assert(sizeof(vf_fruc_frame_data) == 160, "NvOFFRUC_FRAMEDATA size mismatch");
_Static_assert(sizeof(vf_fruc_process_in) == 312, "NvOFFRUC_PROCESS_IN_PARAMS size mismatch");
_Static_assert(sizeof(vf_fruc_process_out) == 304, "NvOFFRUC_PROCESS_OUT_PARAMS size mismatch");
_Static_assert(sizeof(vf_fruc_register_param) == 96, "NvOFFRUC_REGISTER_RESOURCE_PARAM size mismatch");
_Static_assert(sizeof(vf_fruc_unregister_param) == 88, "NvOFFRUC_UNREGISTER_RESOURCE_PARAM size mismatch");

typedef int32_t (*pfn_fruc_create)(const vf_fruc_create_param *, void **);
typedef int32_t (*pfn_fruc_register)(void *, const vf_fruc_register_param *);
typedef int32_t (*pfn_fruc_unregister)(void *, const vf_fruc_unregister_param *);
typedef int32_t (*pfn_fruc_process)(void *, const vf_fruc_process_in *, vf_fruc_process_out *);
typedef int32_t (*pfn_fruc_destroy)(void *);

struct nvfruc {
    struct engine_config cfg;
    void *cuda_lib;
    void *cudart_lib;
    void *fruc_lib;

    CUresult (*cuInit)(uint32_t);
    CUresult (*cuDeviceGetCount)(int *);
    CUresult (*cuDeviceGet)(CUdevice *, int);
    CUresult (*cuDeviceGetName)(char *, int, CUdevice);
    CUresult (*cuDevicePrimaryCtxRetain)(CUcontext *, CUdevice);
    CUresult (*cuDevicePrimaryCtxRelease)(CUdevice);
    CUresult (*cuCtxSetCurrent)(CUcontext);
    CUresult (*cuCtxSynchronize)(void);
    CUresult (*cuMemAlloc)(CUdeviceptr *, size_t);
    CUresult (*cuMemFree)(CUdeviceptr);
    CUresult (*cuMemcpy2D)(const vf_cuda_memcpy2d *);

    pfn_fruc_create fn_create;
    pfn_fruc_register fn_register;
    pfn_fruc_unregister fn_unregister;
    pfn_fruc_process fn_process;
    pfn_fruc_destroy fn_destroy;

    CUdevice dev;
    CUcontext ctx;
    bool ctx_retained;
    void *handle;
    bool registered;

    /* Linear NV12 device buffers: [0]=frame A, [1]=frame B, [2]=output.
     * In CuDevicePtr mode NvOFFRUC expects pointers to host uint64_t slots. */
    uint64_t dev_slots[3];
    uint8_t *host_buf;
    size_t nv12_size;

    int cur_slot; /* 0 or 1 */
    int pushed;   /* 0, 1, or 2 */
    uint64_t calls;
    double last_ms;

    char device_name[256];
    char backend_name[128];
};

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

static void *lib_open(const char *path, bool global_syms)
{
#ifdef _WIN32
    (void)global_syms;
    if (strchr(path, '\\') != NULL || strchr(path, '/') != NULL)
        return (void *)LoadLibraryExA(path, NULL, LOAD_WITH_ALTERED_SEARCH_PATH);
    return (void *)LoadLibraryA(path);
#else
    return dlopen(path, RTLD_NOW | (global_syms ? RTLD_GLOBAL : RTLD_LOCAL));
#endif
}

static void *lib_sym(void *lib, const char *name)
{
#ifdef _WIN32
    return (void *)GetProcAddress((HMODULE)lib, name);
#else
    return dlsym(lib, name);
#endif
}

static void lib_close(void *lib)
{
    if (lib == NULL)
        return;
#ifdef _WIN32
    FreeLibrary((HMODULE)lib);
#else
    dlclose(lib);
#endif
}

static void plugin_dir(char *out, size_t out_sz)
{
    out[0] = '\0';
#ifdef _WIN32
    HMODULE hm = NULL;
    if (GetModuleHandleExA(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS
                           | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
                           (LPCSTR)&plugin_dir, &hm))
    {
        DWORD len = GetModuleFileNameA(hm, out, (DWORD)out_sz);
        if (len > 0 && len < out_sz)
        {
            char *sep = strrchr(out, '\\');
            char *sep2 = strrchr(out, '/');
            if (sep2 != NULL && (sep == NULL || sep2 > sep))
                sep = sep2;
            if (sep != NULL)
                *sep = '\0';
        }
    }
#else
    Dl_info info;
    if (dladdr((void *)&plugin_dir, &info) && info.dli_fname != NULL)
    {
        strncpy(out, info.dli_fname, out_sz - 1);
        out[out_sz - 1] = '\0';
        char *sep = strrchr(out, '/');
        if (sep != NULL)
            *sep = '\0';
    }
#endif
}

static void *try_preload_cudart(const char *dir)
{
#ifdef _WIN32
    char path[1200];
    if (dir != NULL && dir[0] != '\0')
    {
        snprintf(path, sizeof(path), "%s\\cudart64_110.dll", dir);
        void *h = lib_open(path, true);
        if (h != NULL)
            return h;
    }
    return lib_open("cudart64_110.dll", true);
#else
    char path[1200];
    if (dir != NULL && dir[0] != '\0')
    {
        snprintf(path, sizeof(path), "%s/libcudart.so.11.0", dir);
        void *h = lib_open(path, true);
        if (h != NULL)
            return h;
        DIR *d = opendir(dir);
        if (d != NULL)
        {
            struct dirent *ent;
            while ((ent = readdir(d)) != NULL)
            {
                if (strncmp(ent->d_name, "libcudart.so.11.", 16) == 0)
                {
                    snprintf(path, sizeof(path), "%s/%s", dir, ent->d_name);
                    h = lib_open(path, true);
                    if (h != NULL)
                    {
                        closedir(d);
                        return h;
                    }
                }
            }
            closedir(d);
        }
    }
    void *h = lib_open("libcudart.so.11.0", true);
    if (h != NULL)
        return h;
    return lib_open("libcudart.so", true);
#endif
}

static bool file_exists(const char *path)
{
#ifdef _WIN32
    DWORD attr = GetFileAttributesA(path);
    return attr != INVALID_FILE_ATTRIBUTES && !(attr & FILE_ATTRIBUTE_DIRECTORY);
#else
    FILE *fp = fopen(path, "rb");
    if (fp != NULL)
    {
        fclose(fp);
        return true;
    }
    return false;
#endif
}

static void *try_open_fruc_in(const char *dir, void **cudart_out)
{
#ifdef _WIN32
    const char *libname = "NvOFFRUC.dll";
    const char sep = '\\';
#else
    const char *libname = "libNvOFFRUC.so";
    const char sep = '/';
#endif
    if (dir != NULL && dir[0] != '\0')
    {
        char path[1200];
        snprintf(path, sizeof(path), "%s%c%s", dir, sep, libname);
        if (!file_exists(path))
            return NULL;
        if (*cudart_out == NULL)
            *cudart_out = try_preload_cudart(dir);
        return lib_open(path, false);
    }
    if (*cudart_out == NULL)
        *cudart_out = try_preload_cudart(NULL);
    return lib_open(libname, false);
}

static void pack_nv12(uint8_t *dst, const struct engine_frame *in,
                      int w, int h, bool semiplanar)
{
    for (int y = 0; y < h; y++)
        memcpy(dst + (size_t)y * w, in->plane[0] + (size_t)y * in->pitch[0], (size_t)w);

    uint8_t *uv = dst + (size_t)w * h;
    const int cw = w / 2, ch = h / 2;
    if (semiplanar)
    {
        for (int y = 0; y < ch; y++)
            memcpy(uv + (size_t)y * w, in->plane[1] + (size_t)y * in->pitch[1], (size_t)w);
    }
    else
    {
        for (int y = 0; y < ch; y++)
        {
            const uint8_t *u = in->plane[1] + (size_t)y * in->pitch[1];
            const uint8_t *v = in->plane[2] + (size_t)y * in->pitch[2];
            uint8_t *row = uv + (size_t)y * w;
            for (int x = 0; x < cw; x++)
            {
                row[x * 2] = u[x];
                row[x * 2 + 1] = v[x];
            }
        }
    }
}

static void unpack_nv12(const struct engine_frame *out, const uint8_t *src,
                        int w, int h, bool semiplanar)
{
    for (int y = 0; y < h; y++)
        memcpy(out->plane[0] + (size_t)y * out->pitch[0], src + (size_t)y * w, (size_t)w);

    const uint8_t *uv = src + (size_t)w * h;
    const int cw = w / 2, ch = h / 2;
    if (semiplanar)
    {
        for (int y = 0; y < ch; y++)
            memcpy(out->plane[1] + (size_t)y * out->pitch[1], uv + (size_t)y * w, (size_t)w);
    }
    else
    {
        for (int y = 0; y < ch; y++)
        {
            uint8_t *u = out->plane[1] + (size_t)y * out->pitch[1];
            uint8_t *v = out->plane[2] + (size_t)y * out->pitch[2];
            const uint8_t *row = uv + (size_t)y * w;
            for (int x = 0; x < cw; x++)
            {
                u[x] = row[x * 2];
                v[x] = row[x * 2 + 1];
            }
        }
    }
}

static void copy_native_frame(const struct engine_frame *out,
                              const struct engine_frame *in,
                              int w, int h, bool semiplanar)
{
    for (int y = 0; y < h; y++)
        memcpy(out->plane[0] + (size_t)y * out->pitch[0],
               in->plane[0] + (size_t)y * in->pitch[0], (size_t)w);
    const int cw = w / 2, ch = h / 2;
    if (semiplanar)
    {
        for (int y = 0; y < ch; y++)
            memcpy(out->plane[1] + (size_t)y * out->pitch[1],
                   in->plane[1] + (size_t)y * in->pitch[1], (size_t)w);
    }
    else
    {
        for (int y = 0; y < ch; y++)
        {
            memcpy(out->plane[1] + (size_t)y * out->pitch[1],
                   in->plane[1] + (size_t)y * in->pitch[1], (size_t)cw);
            memcpy(out->plane[2] + (size_t)y * out->pitch[2],
                   in->plane[2] + (size_t)y * in->pitch[2], (size_t)cw);
        }
    }
}

static bool cuda_upload(nvfruc_t *f, int slot, const uint8_t *src)
{
    const vf_cuda_memcpy2d cp = {
        .srcMemoryType = CU_MEMORYTYPE_HOST,
        .srcHost = src,
        .srcPitch = (size_t)f->cfg.width,
        .dstMemoryType = CU_MEMORYTYPE_DEVICE,
        .dstDevice = f->dev_slots[slot],
        .dstPitch = (size_t)f->cfg.width,
        .WidthInBytes = (size_t)f->cfg.width,
        .Height = (size_t)f->cfg.height * 3 / 2,
    };
    return f->cuMemcpy2D(&cp) == CUDA_SUCCESS;
}

static bool cuda_download(nvfruc_t *f, int slot, uint8_t *dst)
{
    const vf_cuda_memcpy2d cp = {
        .srcMemoryType = CU_MEMORYTYPE_DEVICE,
        .srcDevice = f->dev_slots[slot],
        .srcPitch = (size_t)f->cfg.width,
        .dstMemoryType = CU_MEMORYTYPE_HOST,
        .dstHost = dst,
        .dstPitch = (size_t)f->cfg.width,
        .WidthInBytes = (size_t)f->cfg.width,
        .Height = (size_t)f->cfg.height * 3 / 2,
    };
    return f->cuMemcpy2D(&cp) == CUDA_SUCCESS;
}

nvfruc_t *nvfruc_new(const struct engine_config *cfg, bool verbose)
{
    if (!cfg->interpolate)
        return NULL;
    if (cfg->bits != 8 || cfg->color != COLOR_COPY
     || (cfg->width & 1) != 0 || (cfg->height & 1) != 0)
    {
        if (verbose)
            log_msg(cfg, "NvOFFRUC supports 8-bit SDR even-sized frames only — falling back");
        return NULL;
    }

    nvfruc_t *f = calloc(1, sizeof(*f));
    if (f == NULL)
        return NULL;
    f->cfg = *cfg;

    /* 1. Try loading NvOFFRUC from configured dir, FRUC_LIB_DIR, plugin dir, or loader path */
    char pdir[1024], sub[1040];
    const char *env_dir = getenv("FRUC_LIB_DIR");
    plugin_dir(pdir, sizeof(pdir));

    if (cfg->nvfruc_dir != NULL && cfg->nvfruc_dir[0] != '\0')
        f->fruc_lib = try_open_fruc_in(cfg->nvfruc_dir, &f->cudart_lib);
    if (f->fruc_lib == NULL && env_dir != NULL && env_dir[0] != '\0')
        f->fruc_lib = try_open_fruc_in(env_dir, &f->cudart_lib);
    if (f->fruc_lib == NULL && pdir[0] != '\0')
    {
        f->fruc_lib = try_open_fruc_in(pdir, &f->cudart_lib);
        if (f->fruc_lib == NULL)
        {
#ifdef _WIN32
            snprintf(sub, sizeof(sub), "%s\\nvoffruc", pdir);
#else
            snprintf(sub, sizeof(sub), "%s/nvoffruc", pdir);
#endif
            f->fruc_lib = try_open_fruc_in(sub, &f->cudart_lib);
        }
    }
    if (f->fruc_lib == NULL)
        f->fruc_lib = try_open_fruc_in(NULL, &f->cudart_lib);

    if (f->fruc_lib == NULL)
    {
        if (verbose)
            log_msg(cfg, "NvOFFRUC library not found (place NvOFFRUC.dll/libNvOFFRUC.so "
                         "and CUDA 11 runtime in plugin folder or set --smooth-nvfruc-dir)");
        goto fail;
    }

    f->fn_create = (pfn_fruc_create)lib_sym(f->fruc_lib, "NvOFFRUCCreate");
    f->fn_register = (pfn_fruc_register)lib_sym(f->fruc_lib, "NvOFFRUCRegisterResource");
    f->fn_unregister = (pfn_fruc_unregister)lib_sym(f->fruc_lib, "NvOFFRUCUnregisterResource");
    f->fn_process = (pfn_fruc_process)lib_sym(f->fruc_lib, "NvOFFRUCProcess");
    f->fn_destroy = (pfn_fruc_destroy)lib_sym(f->fruc_lib, "NvOFFRUCDestroy");
    if (!f->fn_create || !f->fn_register || !f->fn_unregister
     || !f->fn_process || !f->fn_destroy)
    {
        if (verbose)
            log_msg(cfg, "NvOFFRUC library is missing required exported symbols — falling back");
        goto fail;
    }

    /* 2. Dynamically load CUDA Driver API */
#ifdef _WIN32
    f->cuda_lib = lib_open("nvcuda.dll", false);
#else
    f->cuda_lib = lib_open("libcuda.so.1", false);
#endif
    if (f->cuda_lib == NULL)
    {
        if (verbose)
            log_msg(cfg, "NVIDIA CUDA driver not found — falling back");
        goto fail;
    }

#define LOAD_CU(dst, sym) \
    if ((f->dst = lib_sym(f->cuda_lib, sym)) == NULL) { \
        if (verbose) log_msg(cfg, "CUDA driver missing " sym " — falling back"); \
        goto fail; \
    }
    LOAD_CU(cuInit, "cuInit");
    LOAD_CU(cuDeviceGetCount, "cuDeviceGetCount");
    LOAD_CU(cuDeviceGet, "cuDeviceGet");
    LOAD_CU(cuDeviceGetName, "cuDeviceGetName");
    LOAD_CU(cuDevicePrimaryCtxRetain, "cuDevicePrimaryCtxRetain");
    LOAD_CU(cuDevicePrimaryCtxRelease, "cuDevicePrimaryCtxRelease_v2");
    LOAD_CU(cuCtxSetCurrent, "cuCtxSetCurrent");
    LOAD_CU(cuCtxSynchronize, "cuCtxSynchronize");
    LOAD_CU(cuMemAlloc, "cuMemAlloc_v2");
    LOAD_CU(cuMemFree, "cuMemFree_v2");
    LOAD_CU(cuMemcpy2D, "cuMemcpy2D_v2");
#undef LOAD_CU

    int count = 0;
    if (f->cuInit(0) != CUDA_SUCCESS || f->cuDeviceGetCount(&count) != CUDA_SUCCESS
     || count <= 0 || f->cuDeviceGet(&f->dev, 0) != CUDA_SUCCESS)
    {
        if (verbose)
            log_msg(cfg, "No usable CUDA device found for NvOFFRUC — falling back");
        goto fail;
    }
    if (f->cuDeviceGetName(f->device_name, sizeof(f->device_name), f->dev) != CUDA_SUCCESS)
        snprintf(f->device_name, sizeof(f->device_name), "NVIDIA CUDA GPU");

    if (f->cuDevicePrimaryCtxRetain(&f->ctx, f->dev) != CUDA_SUCCESS)
    {
        if (verbose)
            log_msg(cfg, "cuDevicePrimaryCtxRetain failed for NvOFFRUC — falling back");
        goto fail;
    }
    f->ctx_retained = true;
    if (f->cuCtxSetCurrent(f->ctx) != CUDA_SUCCESS)
        goto fail;

    /* 3. Allocate contiguous linear NV12 device buffers & host staging buffer */
    f->nv12_size = (size_t)cfg->width * (size_t)cfg->height * 3 / 2;
    f->host_buf = malloc(f->nv12_size);
    if (f->host_buf == NULL)
        goto fail;
    for (int i = 0; i < 3; i++)
    {
        if (f->cuMemAlloc(&f->dev_slots[i], f->nv12_size) != CUDA_SUCCESS)
        {
            if (verbose)
                log_msg(cfg, "CUDA memory allocation failed for NvOFFRUC — falling back");
            goto fail;
        }
    }

    /* 4. Create & register NvOFFRUC session */
    const vf_fruc_create_param cp = {
        .uiWidth = (uint32_t)cfg->width,
        .uiHeight = (uint32_t)cfg->height,
        .pDevice = NULL,
        .eResourceType = VF_FRUC_RES_CUDA,
        .eSurfaceFormat = VF_FRUC_FMT_NV12,
        .eCUDAResourceType = VF_FRUC_CUDA_DEV_PTR,
    };
    if (f->fn_create(&cp, &f->handle) != 0 || f->handle == NULL)
    {
        if (verbose)
            log_msg(cfg, "NvOFFRUCCreate failed (requires Turing/RTX 20+ and compatible driver) — falling back");
        f->handle = NULL;
        goto fail;
    }

    vf_fruc_register_param rp = { 0 };
    for (int i = 0; i < 3; i++)
        rp.pArrResource[i] = &f->dev_slots[i];
    rp.uiCount = 3;
    if (f->fn_register(f->handle, &rp) != 0)
    {
        if (verbose)
            log_msg(cfg, "NvOFFRUCRegisterResource failed — falling back");
        goto fail;
    }
    f->registered = true;

    snprintf(f->backend_name, sizeof(f->backend_name),
             "NVIDIA NvOFFRUC (NVOFA + CUDA)");
    char msg[512];
    snprintf(msg, sizeof(msg), "GPU detected: %s (NVIDIA) — backend: %s",
             f->device_name, f->backend_name);
    log_msg(cfg, msg);
    return f;

fail:
    nvfruc_delete(f);
    return NULL;
}

void nvfruc_delete(nvfruc_t *f)
{
    if (f == NULL)
        return;
    if (f->ctx_retained && f->cuCtxSetCurrent)
        f->cuCtxSetCurrent(f->ctx);
    if (f->handle != NULL)
    {
        if (f->registered && f->fn_unregister)
        {
            vf_fruc_unregister_param up = { 0 };
            for (int i = 0; i < 3; i++)
                up.pArrResource[i] = &f->dev_slots[i];
            up.uiCount = 3;
            f->fn_unregister(f->handle, &up);
        }
        if (f->fn_destroy)
            f->fn_destroy(f->handle);
    }
    if (f->cuMemFree)
    {
        for (int i = 0; i < 3; i++)
            if (f->dev_slots[i] != 0)
                f->cuMemFree(f->dev_slots[i]);
    }
    if (f->ctx_retained && f->cuDevicePrimaryCtxRelease)
        f->cuDevicePrimaryCtxRelease(f->dev);
    free(f->host_buf);
    lib_close(f->fruc_lib);
    lib_close(f->cudart_lib);
    lib_close(f->cuda_lib);
    free(f);
}

bool nvfruc_process(nvfruc_t *f, const struct engine_frame *in, int count,
                    const float *times, const struct engine_frame *out)
{
    const double start = now_ms();
    if (count > ENGINE_MAX_OUT)
        return false;
    if (f->cuCtxSetCurrent(f->ctx) != CUDA_SUCCESS)
        return false;

    const int w = f->cfg.width, h = f->cfg.height;
    const bool sp = f->cfg.semiplanar;
    if (in != NULL)
    {
        f->cur_slot = !f->cur_slot;
        pack_nv12(f->host_buf, in, w, h, sp);
        if (!cuda_upload(f, f->cur_slot, f->host_buf))
            return false;
        if (f->pushed < 2)
            f->pushed++;
    }
    else if (f->pushed == 0)
        return false;

    const int prev_slot = !f->cur_slot;
    for (int n = 0; n < count; n++)
    {
        const float t = (f->pushed == 2) ? times[n] : 1.f;
        if (t >= 0.995f)
        {
            if (in != NULL)
                copy_native_frame(&out[n], in, w, h, sp);
            else if (!cuda_download(f, f->cur_slot, f->host_buf))
                return false;
            else
                unpack_nv12(&out[n], f->host_buf, w, h, sp);
            continue;
        }
        if (t <= 0.005f)
        {
            if (!cuda_download(f, prev_slot, f->host_buf))
                return false;
            unpack_nv12(&out[n], f->host_buf, w, h, sp);
            continue;
        }

        /* NvOFFRUC is stateful: feed A with bSkipWarp, then B requesting base + t. */
        const double base = 2.0 * (double)(f->calls++);
        bool repeated = false;
        vf_fruc_process_in ip = { 0 };
        vf_fruc_process_out op = { 0 };

        ip.stFrameDataInput.pFrame = &f->dev_slots[prev_slot];
        ip.stFrameDataInput.nTimeStamp = base;
        ip.stFrameDataInput.nCuSurfacePitch = (size_t)w;
        ip.flags = 1; /* bSkipWarp */
        op.stFrameDataOutput.pFrame = &f->dev_slots[2];
        op.stFrameDataOutput.nTimeStamp = base;
        op.stFrameDataOutput.nCuSurfacePitch = (size_t)w;
        op.stFrameDataOutput.bHasFrameRepetitionOccurred = &repeated;
        if (f->fn_process(f->handle, &ip, &op) != 0)
            return false;

        ip.stFrameDataInput.pFrame = &f->dev_slots[f->cur_slot];
        ip.stFrameDataInput.nTimeStamp = base + 1.0;
        ip.flags = 0;
        op.stFrameDataOutput.nTimeStamp = base + (double)t;
        repeated = false;
        if (f->fn_process(f->handle, &ip, &op) != 0)
            return false;

        if (f->cuCtxSynchronize() != CUDA_SUCCESS)
            return false;
        if (!cuda_download(f, 2, f->host_buf))
            return false;
        unpack_nv12(&out[n], f->host_buf, w, h, sp);
    }

    f->last_ms = now_ms() - start;
    return true;
}

double nvfruc_last_ms(const nvfruc_t *f) { return f->last_ms; }
const char *nvfruc_device(const nvfruc_t *f) { return f->device_name; }
const char *nvfruc_backend(const nvfruc_t *f) { return f->backend_name; }

#else /* !NVFRUC_SUPPORTED_ARCH */

nvfruc_t *nvfruc_new(const struct engine_config *cfg, bool verbose)
{
    if (verbose)
        log_msg(cfg, "NvOFFRUC is supported on 64-bit Windows/Linux x86_64 only — falling back");
    return NULL;
}

void nvfruc_delete(nvfruc_t *f) { (void)f; }

bool nvfruc_process(nvfruc_t *f, const struct engine_frame *in, int count,
                    const float *times, const struct engine_frame *out)
{
    (void)f; (void)in; (void)count; (void)times; (void)out;
    return false;
}

double nvfruc_last_ms(const nvfruc_t *f) { (void)f; return 0.0; }
const char *nvfruc_device(const nvfruc_t *f) { (void)f; return ""; }
const char *nvfruc_backend(const nvfruc_t *f) { (void)f; return ""; }

#endif
