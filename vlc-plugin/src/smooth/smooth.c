/*****************************************************************************
 * smooth.c: motion interpolation and HDR tuning for VLC 3.0.x
 *****************************************************************************
 * SPDX-License-Identifier: LGPL-2.1-or-later
 *
 * Why this registers as "postproc": VLC 3 runs ordinary video filters in its
 * "interactive" chain, which keeps only one output picture per input. Only
 * "deinterlace" and "postproc" go in the "static" chain, which accepts several
 * (see ThreadChangeFilters() in src/video_output/video_output.c). When this
 * filter declines to open, VLC falls back to the stock postproc module.
 *****************************************************************************/

#ifndef MODULE_STRING
# define MODULE_STRING "velflow"
#endif
#ifndef N_
# define N_(str) (str)
#endif

#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#ifdef _WIN32
/* VLC 3.0's Windows vlc_threads.h defines static inline vlc_poll() calling
 * poll() without a prototype, which GCC 14+ rejects by default. */
struct pollfd;
int poll(struct pollfd *, unsigned, int);
#endif
#include <vlc_common.h>
#include <vlc_configuration.h>
#include <vlc_fs.h>
#include <vlc_plugin.h>
#include <vlc_filter.h>
#include <vlc_codec.h>
#include <vlc_picture.h>
#include <vlc_picture_pool.h>

#include "../core/analysis.h"
#include "../core/engine.h"
#include "display.h"

#define MAX_FPS 240
/* Larger gaps are seeks, stalls or slideshows, not motion. */
#define MAX_GAP (CLOCK_FREQ / 5)
/* The video is shown this much later than its timestamps. VLC asks for the
 * added pictures only one output frame before the first is due, which is too
 * short for high-refresh batches (e.g. 24->144 fps). 33 ms stays below what
 * people notice against the sound while preventing late-frame drops. */
#define LATENCY (CLOCK_FREQ / 30)

enum { QUALITY_FULL, QUALITY_FAST, QUALITY_OFF };

struct filter_sys_t
{
    engine_t       *engine;
    analysis_t     *analysis;
    picture_pool_t *pool;     /* fallback when VLC's 4-slot private_pool is full */
    struct engine_config cfg;
    char           *nvfruc_dir;
    bool            started;  /* the engine is created with the first picture */

    bool        interpolate, anime;
    double      period;       /* exact output frame duration in ticks */
    vlc_tick_t  latency;      /* display delay, clamped below source interval */
    vlc_tick_t  grid_origin;  /* free-running output grid anchor, source time */
    int64_t     grid_step;    /* next integer slot index from grid_origin */

    vlc_tick_t  last;         /* source time of the last picture */
    bool        last_repeat;
    /* The two pictures held by the engine */
    vlc_tick_t  from, to;
    bool        cut;

    int         quality;
    float       cost;         /* smoothed, in milliseconds */
    int         samples;

    uint64_t    in, made, skipped, repeats, cuts;
    float       worst;
};

static int  Open(vlc_object_t *);
static void Close(vlc_object_t *);
static int  OpenHwGate(vlc_object_t *);

static const char *const motion_values[] = { "motion", "anime", "off" };
static const char *const motion_names[] = {
    N_("Film and video"), N_("Anime and cartoons"), N_("Off"),
};

static const char *const backend_values[] = { "auto", "vendor", "nvfruc", "velflow" };
static const char *const backend_names[] = {
    N_("Auto (NvOFFRUC if installed, else VK_NV_optical_flow, else VelFlow v2.3)"),
    N_("Vendor hardware (NvOFFRUC / VK_NV_optical_flow, fallback if unavailable)"),
    N_("NVIDIA NvOFFRUC SDK (user-supplied NvOFFRUC.dll / libNvOFFRUC.so)"),
    N_("VelFlow v2.3 compute shaders"),
};

static const char *const upscale_values[] = { "auto", "rcas", "off" };
static const char *const upscale_names[] = {
    N_("Auto (AMD FidelityFX RCAS-style adaptive sharpening)"),
    N_("RCAS adaptive sharpening"),
    N_("Off"),
};

vlc_module_begin()
    set_shortname(N_("VelFlow"))
    set_description(N_("VelFlow — Smooth motion and HDR tuning"))
    set_category(CAT_VIDEO)
    set_subcategory(SUBCAT_VIDEO_VFILTER)
    set_capability("video filter", 10) /* tried before the stock postproc */
    add_shortcut("postproc")
    add_bool("smooth-enable", true, N_("Enable"),
             N_("When off, the standard post-processing filter is used."), false)

    set_section(N_("Motion"), NULL)
    add_string("smooth-motion", "motion", N_("Motion smoothing"),
               N_("The anime mode skips repeated drawings. It shows the video "
                  "about one frame later, which --audio-desync can match."),
               false)
        change_string_list(motion_values, motion_names)
    add_string("smooth-backend", "auto", N_("GPU frame-gen backend"),
               N_("Uses optional NVIDIA NvOFFRUC (8-bit SDR only, user-supplied) "
                  "or VK_NV_optical_flow hardware when available, and falls back "
                  "automatically to VelFlow v2.3 compute shaders."), false)
        change_string_list(backend_values, backend_names)
    add_string("smooth-nvfruc-dir", "", N_("NvOFFRUC library folder"),
               N_("Optional folder containing libNvOFFRUC.so / NvOFFRUC.dll and "
                  "the CUDA 11 runtime. Empty also checks FRUC_LIB_DIR, the plugin "
                  "folder, and the system library path."), true)
    add_float_with_range("smooth-strength", 1.0, 0.0, 1.0,
                         N_("Interpolation strength"),
                         N_("1.0 is full optical flow; lower values fade cleanly "
                            "toward the nearest native frame."), false)
    add_integer_with_range("smooth-fps", 0, 0, MAX_FPS,
                           N_("Target frame rate"),
                           N_("0 matches the screen. Going above the screen's "
                              "rate makes VLC drop frames."), false)
    add_integer("smooth-max-height", 1440, N_("Largest video height to smooth"),
                N_("Videos up to this height are also decoded in software, "
                   "which smoothing needs."), true)

    set_section(N_("HDR"), NULL)
    add_bool("smooth-hdr", true, N_("Convert HDR to SDR"),
             N_("Turn this off if your screen is in HDR mode."), false)
    add_integer_with_range("smooth-hdr-white", 203, 80, 1000,
                           N_("SDR white level (nits)"),
                           N_("Lower is brighter, higher keeps more detail in "
                              "highlights."), false)
    add_integer_with_range("smooth-hdr-peak", 0, 0, 10000,
                           N_("HDR peak brightness (nits)"),
                           N_("0 reads it from the video."), true)
    add_float_with_range("smooth-exposure", 1.0, 0.25, 4.0, N_("HDR exposure"),
                         N_("Brightness applied before HDR conversion."), false)

    set_section(N_("Picture"), NULL)
    add_string("smooth-upscale", "auto", N_("Adaptive sharpening"),
               N_("FidelityFX RCAS-style clamped adaptive sharpening in the "
                  "motion-compensated pass (zero haloing)."), false)
        change_string_list(upscale_values, upscale_names)
    add_float_with_range("smooth-sharpness", 0.0, 0.0, 1.0, N_("Sharpness"),
                         N_("0 uses the preset default for the selected sharpening "
                            "mode (auto: 0.22, rcas: 0.35, off: 0.0)."), false)
    add_float_with_range("smooth-look", 0.0, 0.0, 1.0, N_("HDR look"),
                         N_("Adds contrast and colour to normal videos."), false)
    add_float_with_range("smooth-contrast", 1.0, 0.5, 1.5, N_("Contrast"),
                         N_("Contrast"), false)
    add_float_with_range("smooth-saturation", 1.0, 0.0, 2.0, N_("Saturation"),
                         N_("Saturation"), false)
    add_float_with_range("smooth-shadows", 0.0, 0.0, 1.0, N_("Lift shadows"),
                         N_("Lift shadows"), false)
    set_callbacks(Open, Close)

    add_submodule()
    set_description(N_("Smooth motion decoder selection"))
    set_capability("hw decoder", 10000)
    set_callbacks(OpenHwGate, NULL)
vlc_module_end()

static bool MotionWanted(vlc_object_t *obj, bool *anime)
{
    char *mode = var_InheritString(obj, "smooth-motion");
    const bool wanted = mode == NULL || strcmp(mode, "off") != 0;
    if (anime != NULL)
        *anime = mode != NULL && strcmp(mode, "anime") == 0;
    free(mode);
    return wanted;
}

/*
 * Hardware decoders output GPU surfaces that this filter cannot read. VLC
 * would bridge that with its "chain" filter, which keeps only one picture per
 * input and so loses every added frame.
 *
 * This module is asked first when VLC looks for a hardware decoder. It never
 * provides one: VLC_ETIMEOUT ends the search (software decoding), while any
 * other error lets VLC carry on to the real hardware decoders.
 *
 * Only the first argument, whose parent is the decoder, is used: the others
 * have changed between 3.0.x releases.
 */
static int OpenHwGate(vlc_object_t *va)
{
    const decoder_t *dec = (const decoder_t *)va->obj.parent;

    if (!var_InheritBool(va, "smooth-enable") || !MotionWanted(va, NULL))
        return VLC_EGENERIC;

    char *filters = var_InheritString(va, "video-filter");
    const bool wanted = filters != NULL && strstr(filters, "postproc") != NULL;
    free(filters);
    if (!wanted)
        return VLC_EGENERIC;

    unsigned height = dec->fmt_in.video.i_height;
    if (height == 0)
        height = dec->fmt_out.video.i_height;
    if (height > var_InheritInteger(va, "smooth-max-height"))
        return VLC_EGENERIC;

    msg_Dbg(va, "using software decoding so the video can be smoothed");
    return VLC_ETIMEOUT;
}

static void LogEngine(void *opaque, const char *msg)
{
    msg_Warn((filter_t *)opaque, "%s", msg);
}

static struct engine_frame Planes(const filter_t *filter, const picture_t *pic)
{
    /* YV12 stores V before U */
    const bool swap = filter->fmt_in.video.i_chroma == VLC_CODEC_YV12;
    struct engine_frame f = { { NULL }, { 0 } };
    for (int i = 0; i < pic->i_planes && i < 3; i++)
    {
        const plane_t *p = &pic->p[swap && i > 0 ? 3 - i : i];
        f.plane[i] = p->p_pixels;
        f.pitch[i] = p->i_pitch;
    }
    return f;
}

static inline vlc_tick_t GridTime(const filter_sys_t *sys, int64_t step)
{
    return sys->grid_origin + (vlc_tick_t)llround((double)step * sys->period);
}

static inline void GridReset(filter_sys_t *sys, vlc_tick_t origin, int64_t step)
{
    sys->grid_origin = origin;
    sys->grid_step = step;
}

static void Reset(filter_sys_t *sys)
{
    if (sys->analysis != NULL)
        analysis_reset(sys->analysis);
    sys->grid_origin = sys->last = sys->from = sys->to = VLC_TICK_INVALID;
    sys->grid_step = 0;
    sys->last_repeat = false;
    sys->cut = true;
}

static void Flush(filter_t *filter)
{
    Reset(filter->p_sys);
}

static void WriteStatus(const filter_sys_t *sys, const char *state)
{
    char *dir = config_GetUserDir(VLC_CACHE_DIR);
    if (dir == NULL)
        return;
    vlc_mkdir(dir, 0700);
    char path[1024];
    const int n = snprintf(path, sizeof(path), "%s" DIR_SEP "velflow.status", dir);
    free(dir);
    if (n <= 0 || (size_t)n >= sizeof(path))
        return;
    FILE *fp = vlc_fopen(path, "wb");
    if (fp == NULL)
        return;
    const char *gpu = sys->engine != NULL ? engine_device(sys->engine) : NULL;
    const char *backend = sys->engine != NULL ? engine_backend(sys->engine) : NULL;
    fprintf(fp, "State: %s\n", state);
    if (gpu != NULL && gpu[0] != '\0')
        fprintf(fp, "GPU: %s\n", gpu);
    if (backend != NULL && backend[0] != '\0')
        fprintf(fp, "Backend: %s\n", backend);
    fprintf(fp, "Video: %dx%d | Target: %.2f fps\n",
            sys->cfg.width, sys->cfg.height,
            sys->period > 0.0 ? (double)CLOCK_FREQ / sys->period : 0.0);
    fclose(fp);
}

static void GiveUp(filter_t *filter, const char *why)
{
    filter_sys_t *sys = filter->p_sys;
    msg_Warn(filter, "%s, playing the video unchanged", why);
    char status[256];
    snprintf(status, sizeof(status), "%s (playing unchanged)", why);
    WriteStatus(sys, status);
    engine_delete(sys->engine);
    sys->engine = NULL;
}

/*
 * VLC 3.0's static filter private_pool only reserves 4 pictures, which starves
 * 120/144+ fps, HDR/look, and anime batches. Try VLC's pool silently first,
 * then overflow into a preallocated local pool so frames are never dropped.
 */
static picture_t *AllocPicture(filter_t *filter)
{
    filter_sys_t *sys = filter->p_sys;
    picture_t *pic = NULL;

    if (filter->owner.video.buffer_new != NULL)
        pic = filter->owner.video.buffer_new(filter);
    if (pic != NULL)
        return pic;

    if (sys->pool == NULL)
        sys->pool = picture_pool_NewFromFormat(&filter->fmt_out.video,
                                               ENGINE_MAX_OUT + 4);
    if (sys->pool != NULL)
        pic = picture_pool_Get(sys->pool);
    if (pic != NULL)
        return pic;

    return picture_NewFromFormat(&filter->fmt_out.video);
}

/* Steps quality down when the GPU cannot keep up. */
static void Pace(filter_t *filter, vlc_tick_t gap)
{
    filter_sys_t *sys = filter->p_sys;
    const float ms = (float)engine_last_ms(sys->engine);
    const float deadline = (float)(sys->period + sys->latency) / 1000.f - 4.f;
    const float interval = gap > 0 ? (float)gap / 1000.f - 2.f : deadline;
    const float budget = __MAX(__MIN(deadline, interval), 8.f);

    sys->worst = __MAX(sys->worst, ms);
    if (++sys->samples <= 5) /* GPUs wake up slowly */
    {
        sys->cost = ms;
        return;
    }
    sys->cost += (ms - sys->cost) * 0.1f;
    if (sys->samples < 25 || sys->cost <= budget)
        return;

    sys->quality++;
    sys->samples = 0;
    if (sys->quality == QUALITY_FAST)
    {
        engine_set_fast(sys->engine, true);
        msg_Info(filter, "%.0f ms per picture is too slow, using fast quality",
                 sys->cost);
    }
    else
        msg_Warn(filter, "%.0f ms per picture is too slow for this GPU, "
                 "motion smoothing is off for this video", sys->cost);
}

/*
 * Gives "in" to the engine (it may be NULL) and appends the pictures due at
 * the given times: 0 to 1 between the engine's two pictures.
 */
static bool Render(filter_t *filter, const picture_t *in, const picture_t *props,
                   int count, const float *times, const vlc_tick_t *dates,
                   vlc_tick_t gap, picture_t ***tail)
{
    filter_sys_t *sys = filter->p_sys;
    struct engine_frame out[ENGINE_MAX_OUT], source;
    picture_t *pics[ENGINE_MAX_OUT];
    float t[ENGINE_MAX_OUT];
    int n = 0;
    bool moving = false;

    for (int i = 0; i < count; i++)
    {
        picture_t *pic = AllocPicture(filter);
        if (pic == NULL)
        {
            sys->skipped++;
            continue;
        }
        picture_CopyProperties(pic, props);
        pic->date = dates[i];
        pics[n] = pic;
        out[n] = Planes(filter, pic);
        t[n++] = times[i];
        moving |= times[i] < 1.f;
    }
    if (in == NULL && n == 0)
        return true;
    if (in != NULL)
        source = Planes(filter, in);

    if (!engine_process(sys->engine, in != NULL ? &source : NULL, n, t, out))
    {
        for (int i = 0; i < n; i++)
            picture_Release(pics[i]);
        return false;
    }
    for (int i = 0; i < n; i++)
    {
        **tail = pics[i];
        *tail = &pics[i]->p_next;
    }
    if (moving)
        Pace(filter, gap);
    return true;
}

/*
 * Film and video: emits pictures on a steady fractional output grid across
 * (sys->last, now] without phase-snapping to source timestamps, eliminating
 * beat-frequency judder on non-integer ratios (23.976/25/30/60 -> 144 fps).
 */
static picture_t *FilterMotion(filter_t *filter, picture_t *cur, enum change change)
{
    filter_sys_t *sys = filter->p_sys;
    const vlc_tick_t now = cur->date, gap = now - sys->last;
    const vlc_tick_t period_i = (vlc_tick_t)llround(sys->period);
    const vlc_tick_t tolerance = period_i / 8;
    const bool first = sys->last <= VLC_TICK_INVALID || gap <= 0 || gap > MAX_GAP;
    const bool color = sys->cfg.color != COLOR_COPY;
    float times[ENGINE_MAX_OUT];
    vlc_tick_t dates[ENGINE_MAX_OUT];
    picture_t *head = NULL, **tail = &head;
    int n = 0;

    /* A source that is already fast enough only needs its colours done */
    const bool smooth = sys->interpolate && sys->quality != QUALITY_OFF && !first
                     && gap > period_i + tolerance && change == CHANGE_MOTION;
    bool pass_cur = false;
    vlc_tick_t pass_date = now + sys->latency;

    if (smooth)
    {
        vlc_tick_t slot = GridTime(sys, sys->grid_step);
        while (slot <= sys->last)
            slot = GridTime(sys, ++sys->grid_step);

        for (; slot <= now && n < ENGINE_MAX_OUT;
             slot = GridTime(sys, ++sys->grid_step))
        {
            const float t = (float)(slot - sys->last) / (float)gap;
            if (t >= 0.995f)
            {
                if (!color)
                {
                    pass_cur = true;
                    pass_date = slot + sys->latency;
                    sys->grid_step++;
                    break;
                }
                times[n] = 1.f;
                dates[n++] = slot + sys->latency;
            }
            else
            {
                times[n] = t;
                dates[n++] = slot + sys->latency;
            }
        }
        /* Never let the grid fall behind if a huge gap exceeded ENGINE_MAX_OUT */
        while (GridTime(sys, sys->grid_step) <= now)
            sys->grid_step++;
    }
    else
    {
        if (!first && change == CHANGE_REPEAT
            && sys->interpolate && sys->quality != QUALITY_OFF
            && gap > period_i + tolerance)
        {
            while (GridTime(sys, sys->grid_step) <= now)
                sys->grid_step++;
        }
        else
            GridReset(sys, now, 1);

        if (color)
        {
            times[n] = 1.f;
            dates[n++] = now + sys->latency;
        }
        else
            pass_cur = true;
    }

    /* Without an added picture before or after it, the engine can skip it */
    if ((sys->interpolate && sys->quality != QUALITY_OFF) || color)
        if (!Render(filter, cur, cur, n, n > 0 ? times : NULL,
                    n > 0 ? dates : NULL, gap, &tail))
        {
            GiveUp(filter, "the GPU stopped responding");
            pass_cur = true;
            pass_date = now + sys->latency;
        }

    if (pass_cur && (!color || sys->engine == NULL))
    {
        cur->date = pass_date;
        *tail = cur;
    }
    else
        picture_Release(cur);
    return head;
}

/*
 * Anime: drawings are often shown for two or more pictures. Moving between the
 * drawings, rather than between the pictures, needs to know the next one, so
 * everything is shown one source picture later.
 */
static picture_t *FilterAnime(filter_t *filter, picture_t *cur, enum change change)
{
    filter_sys_t *sys = filter->p_sys;
    const vlc_tick_t now = cur->date, gap = now - sys->last;
    const vlc_tick_t period_i = (vlc_tick_t)llround(sys->period);
    float times[ENGINE_MAX_OUT];
    vlc_tick_t dates[ENGINE_MAX_OUT];
    picture_t *head = NULL, **tail = &head;
    bool ok = true;

    if (sys->last <= VLC_TICK_INVALID || gap <= 0 || gap > MAX_GAP)
    {
        /* First picture: show it at once, and start the grid from it */
        times[0] = 1.f;
        dates[0] = now + sys->latency;
        ok = Render(filter, cur, cur, 1, times, dates, 0, &tail);
        sys->from = sys->to = now;
        GridReset(sys, now, 1);
        sys->cut = true;
        goto done;
    }

    const bool repeat = change == CHANGE_REPEAT;
    const picture_t *in = NULL;
    if (sys->last_repeat && !repeat)
    {
        /* The previous drawing was held: start moving one picture early */
        in = cur;
        sys->from = sys->last - gap;
        sys->to = now;
        sys->cut = change == CHANGE_CUT;
    }

    /* Everything up to the previous picture can now be shown */
    int n = 0;
    for (vlc_tick_t slot = GridTime(sys, sys->grid_step);
         slot <= sys->last && n < ENGINE_MAX_OUT;
         slot = GridTime(sys, ++sys->grid_step))
    {
        float t = 1.f;
        if (slot < sys->to)
        {
            if (sys->cut)
                continue; /* keep showing the old scene */
            t = (float)(slot - sys->from) / (float)(sys->to - sys->from);
            if (t <= 0.f)
                continue;
            if (t > 0.97f)
                t = 1.f;
        }
        else if (slot - sys->to >= period_i)
            continue; /* already showing this drawing */
        times[n] = t;
        dates[n++] = slot + gap + sys->latency;
    }
    while (GridTime(sys, sys->grid_step) <= sys->last)
        sys->grid_step++;
    ok = Render(filter, in, cur, n, n > 0 ? times : NULL,
                n > 0 ? dates : NULL, gap, &tail);

    if (ok && !sys->last_repeat && !repeat)
    {
        ok = Render(filter, cur, cur, 0, NULL, NULL, gap, &tail);
        sys->from = sys->last;
        sys->to = now;
        sys->cut = change == CHANGE_CUT;
    }
    sys->last_repeat = repeat;

done:
    if (ok)
        picture_Release(cur);
    else
    {
        GiveUp(filter, "the GPU stopped responding");
        *tail = cur;
    }
    return head;
}

static picture_t *Filter(filter_t *filter, picture_t *cur)
{
    filter_sys_t *sys = filter->p_sys;

    if (!sys->started)
    {
        sys->started = true;
        sys->engine = engine_new(&sys->cfg);
        if (sys->engine == NULL)
            GiveUp(filter, "smoothing and HDR need a Vulkan GPU");
        else
        {
            msg_Info(filter, "using %s — backend: %s",
                     engine_device(sys->engine), engine_backend(sys->engine));
            WriteStatus(sys, "Active");
        }
    }
    if (sys->engine == NULL || cur->date <= VLC_TICK_INVALID)
        return cur;

    sys->in++;
    if (cur->date == sys->last)
        Reset(sys); /* VLC redisplays a picture after settings change */
    if (sys->in == 2 && sys->last > VLC_TICK_INVALID)
    {
        const vlc_tick_t gap = cur->date - sys->last;
        if (gap > 0 && gap <= MAX_GAP && sys->latency > gap * 3 / 4)
            sys->latency = gap * 3 / 4;
    }

    const bool anime = sys->anime && sys->quality != QUALITY_OFF;
    const enum change change = analysis_push(sys->analysis, cur->p[0].p_pixels,
                                             cur->p[0].i_pitch, anime);
    sys->repeats += change == CHANGE_REPEAT;
    sys->cuts += change == CHANGE_CUT;

    const vlc_tick_t date = cur->date;
    picture_t *out = anime ? FilterAnime(filter, cur, change)
                           : FilterMotion(filter, cur, change);
    sys->last = date;
    for (const picture_t *p = out; p != NULL; p = p->p_next)
        sys->made++;
    return out;
}

static enum engine_matrix Matrix(video_color_space_t space)
{
    return space == COLOR_SPACE_BT601 ? MATRIX_601
         : space == COLOR_SPACE_BT2020 ? MATRIX_2020 : MATRIX_709;
}

static void SetupColor(filter_t *filter, struct engine_config *cfg)
{
    const video_format_t *fmt = &filter->fmt_in.video;

    cfg->src_matrix = cfg->dst_matrix = Matrix(fmt->space);
    cfg->full_range = fmt->b_color_range_full
                   || fmt->i_chroma == VLC_CODEC_J420;
    cfg->contrast = var_InheritFloat(filter, "smooth-contrast");
    cfg->saturation = var_InheritFloat(filter, "smooth-saturation");
    cfg->shadows = var_InheritFloat(filter, "smooth-shadows");
    cfg->exposure = var_InheritFloat(filter, "smooth-exposure");
    cfg->target = var_InheritInteger(filter, "smooth-hdr-white");
    cfg->color = COLOR_COPY;

    if ((fmt->transfer == TRANSFER_FUNC_SMPTE_ST2084
      || fmt->transfer == TRANSFER_FUNC_HLG)
     && var_InheritBool(filter, "smooth-hdr"))
    {
        cfg->color = fmt->transfer == TRANSFER_FUNC_HLG ? COLOR_HLG : COLOR_PQ;
        if (fmt->space == COLOR_SPACE_UNDEF)
            cfg->src_matrix = MATRIX_2020;

        float peak = var_InheritInteger(filter, "smooth-hdr-peak");
        if (peak < 100 && cfg->color == COLOR_PQ)
            peak = fmt->lighting.MaxCLL;
        if (peak < 100 && cfg->color == COLOR_PQ)
            peak = fmt->mastering.max_luminance / 10000.f;
        if (peak < 100 || peak > 10000)
            peak = 1000;
        cfg->peak = __MAX(peak, cfg->target);
        msg_Info(filter, "converting %s to SDR, peak %.0f nits",
                 cfg->color == COLOR_HLG ? "HLG" : "HDR10", cfg->peak);
        return;
    }

    cfg->peak = 1000;
    cfg->look = var_InheritFloat(filter, "smooth-look");
    if (cfg->look > 0 || cfg->shadows > 0 || cfg->contrast != 1.f
     || cfg->saturation != 1.f)
        cfg->color = COLOR_SDR;
}

static int Open(vlc_object_t *obj)
{
    filter_t *filter = (filter_t *)obj;
    const video_format_t *fmt = &filter->fmt_in.video;

    if (!var_InheritBool(filter, "smooth-enable"))
        return VLC_EGENERIC;

    struct engine_config cfg = {
        .width = fmt->i_x_offset + fmt->i_visible_width,
        .height = fmt->i_y_offset + fmt->i_visible_height,
        .bits = 8, .log = LogEngine, .opaque = filter,
    };
    switch (fmt->i_chroma)
    {
        case VLC_CODEC_I420:
        case VLC_CODEC_J420:
        case VLC_CODEC_YV12:
            break;
        case VLC_CODEC_NV12:
            cfg.semiplanar = true;
            break;
        case VLC_CODEC_I420_10L:
            cfg.bits = 10;
            break;
        case VLC_CODEC_P010:
            cfg.bits = 10;
            cfg.shift = 6;
            cfg.semiplanar = true;
            break;
        default:
            msg_Dbg(filter, "unsupported pixel format %4.4s",
                    (const char *)&fmt->i_chroma);
            return VLC_EGENERIC;
    }
    if (fmt->i_chroma != filter->fmt_out.video.i_chroma
     || cfg.width < 64 || cfg.height < 64)
        return VLC_EGENERIC;

    filter_sys_t *sys = calloc(1, sizeof(*sys));
    if (sys == NULL)
        return VLC_ENOMEM;

    SetupColor(filter, &cfg);

    double fps = (double)var_InheritInteger(filter, "smooth-fps");
    if (fps <= 0.0)
    {
        fps = display_refresh_rate();
        if (fps <= 0.0)
            fps = 60.0;
        while (fps > MAX_FPS + 0.5)
            fps *= 0.5;
    }
    if (fps < 24.0)
        fps = 24.0;

    sys->interpolate = MotionWanted(obj, &sys->anime)
        && fmt->i_visible_height <= var_InheritInteger(filter, "smooth-max-height");
    sys->anime &= sys->interpolate;
    cfg.interpolate = sys->interpolate;
    cfg.drawn = sys->anime;

    char *backend_str = var_InheritString(obj, "smooth-backend");
    if (backend_str != NULL && strcmp(backend_str, "vendor") == 0)
        cfg.backend = BACKEND_VENDOR;
    else if (backend_str != NULL && strcmp(backend_str, "nvfruc") == 0)
        cfg.backend = BACKEND_NVFRUC;
    else if (backend_str != NULL && strcmp(backend_str, "velflow") == 0)
        cfg.backend = BACKEND_VELFLOW;
    else
        cfg.backend = BACKEND_AUTO;
    free(backend_str);

    sys->nvfruc_dir = var_InheritString(obj, "smooth-nvfruc-dir");
    cfg.nvfruc_dir = (sys->nvfruc_dir != NULL && sys->nvfruc_dir[0] != '\0')
                   ? sys->nvfruc_dir : NULL;

    char *upscale_str = var_InheritString(obj, "smooth-upscale");
    if (upscale_str != NULL && strcmp(upscale_str, "off") == 0)
        cfg.upscale = UPSCALE_OFF;
    else if (upscale_str != NULL && strcmp(upscale_str, "rcas") == 0)
        cfg.upscale = UPSCALE_RCAS;
    else
        cfg.upscale = UPSCALE_AUTO;
    free(upscale_str);

    float strength = var_InheritFloat(obj, "smooth-strength");
    if (strength < 0.f) strength = 0.f;
    if (strength > 1.f) strength = 1.f;
    cfg.flow_blend = 1.f - strength;

    float sharpness = var_InheritFloat(obj, "smooth-sharpness");
    if (sharpness < 0.f) sharpness = 0.f;
    if (sharpness > 1.f) sharpness = 1.f;
    cfg.sharpness = sharpness;

    sys->period = (double)CLOCK_FREQ / fps;
    sys->latency = LATENCY;
    if (fmt->i_frame_rate > 0 && fmt->i_frame_rate_base > 0)
    {
        const vlc_tick_t src = (vlc_tick_t)((uint64_t)CLOCK_FREQ
                             * fmt->i_frame_rate_base / fmt->i_frame_rate);
        if (src > 0 && sys->latency > src * 3 / 4)
            sys->latency = src * 3 / 4;
    }
    sys->cfg = cfg;
    sys->analysis = analysis_new(cfg.width, cfg.height, cfg.bits, cfg.shift > 0);
    if (sys->analysis == NULL)
    {
        free(sys->nvfruc_dir);
        free(sys);
        return VLC_ENOMEM;
    }

    filter->p_sys = sys;
    Reset(sys);
    filter->pf_video_filter = Filter;
    filter->pf_flush = Flush;
    msg_Info(filter, "%dx%d %4.4s, motion %s, strength %.2f, upscale %s, %.2f fps",
             cfg.width, cfg.height, (const char *)&fmt->i_chroma,
             !sys->interpolate ? "off" : sys->anime ? "anime" : "on",
             strength,
             cfg.upscale == UPSCALE_OFF ? "off" : cfg.upscale == UPSCALE_RCAS ? "rcas" : "auto",
             fps);
    return VLC_SUCCESS;
}

static void Close(vlc_object_t *obj)
{
    filter_t *filter = (filter_t *)obj;
    filter_sys_t *sys = filter->p_sys;

    if (sys->in > 0)
        msg_Info(filter, "pictures in %"PRIu64", out %"PRIu64", skipped %"PRIu64
                 ", repeats %"PRIu64", cuts %"PRIu64"; %.1f ms average, "
                 "%.1f ms worst, quality %d", sys->in, sys->made, sys->skipped,
                 sys->repeats, sys->cuts, sys->cost, sys->worst, sys->quality);
    if (sys->pool != NULL)
        picture_pool_Release(sys->pool);
    if (sys->engine != NULL)
        WriteStatus(sys, "Idle (last video closed)");
    engine_delete(sys->engine);
    analysis_delete(sys->analysis);
    free(sys->nvfruc_dir);
    free(sys);
}
