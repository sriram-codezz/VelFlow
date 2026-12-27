/* GPU engine: colour processing and motion interpolation. Knows nothing about
 * VLC, so it can be tested on its own.
 * SPDX-License-Identifier: LGPL-2.1-or-later */
#ifndef SMOOTH_ENGINE_H
#define SMOOTH_ENGINE_H

#include <stdbool.h>
#include <stdint.h>

#define ENGINE_MAX_OUT 12

enum engine_color { COLOR_COPY, COLOR_SDR, COLOR_PQ, COLOR_HLG };
enum engine_matrix { MATRIX_709, MATRIX_601, MATRIX_2020 };
enum gpu_backend { BACKEND_AUTO = 0, BACKEND_VENDOR = 1, BACKEND_VELFLOW = 2,
                   BACKEND_NVFRUC = 3 };
enum upscale_mode { UPSCALE_OFF = 0, UPSCALE_AUTO = 1, UPSCALE_RCAS = 2 };

struct engine_config
{
    int  width, height;      /* at least 64x64, 4:2:0 only */
    int  bits;               /* 8 to 16 */
    int  shift;              /* unused low bits of 16-bit samples (P010: 6) */
    bool semiplanar;         /* NV12 or P010 */
    bool full_range;
    bool interpolate;        /* false: colour processing only */
    bool drawn;              /* animation: prefer clean outlines */

    enum gpu_backend   backend;
    enum upscale_mode  upscale;
    float flow_blend;        /* 0 = full optical flow, 1 = nearest native frame */
    float sharpness;         /* 0 = neutral, up to 1.0 (RCAS adaptive sharpening) */
    const char *nvfruc_dir;  /* optional folder containing libNvOFFRUC.so / NvOFFRUC.dll */

    enum engine_color  color;
    enum engine_matrix src_matrix, dst_matrix;
    float peak, target;      /* nits */
    float exposure, contrast, saturation; /* 1 is neutral */
    float shadows, look;                  /* 0 is neutral */

    void (*log)(void *opaque, const char *msg);
    void *opaque;
};

struct engine_frame
{
    uint8_t *plane[3];       /* Y, U, V or Y, UV */
    int      pitch[3];
};

typedef struct engine engine_t;

/* Returns NULL when there is no suitable GPU. */
engine_t *engine_new(const struct engine_config *);
void engine_delete(engine_t *);

/* Makes "in" the current picture (NULL keeps the present pair), then renders
 * count pictures. A time of 1
 * (or more) is the current picture; times between 0 and 1 lie between the
 * previous picture and the current one. Returns false if the GPU failed. */
bool engine_process(engine_t *, const struct engine_frame *in, int count,
                    const float *times, const struct engine_frame *out);

/* Trades a little sharpness in moving areas for speed. */
void engine_set_fast(engine_t *, bool fast);

/* Duration of the last engine_process(), in milliseconds. */
double engine_last_ms(const engine_t *);
const char *engine_device(const engine_t *);
const char *engine_backend(const engine_t *);

#endif
