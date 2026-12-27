/* Optional runtime loader for NVIDIA Optical Flow SDK's NvOFFRUC library.
 * Loads user-supplied libNvOFFRUC.so / NvOFFRUC.dll and CUDA Driver API
 * dynamically at runtime — no proprietary headers or binaries are bundled.
 * SPDX-License-Identifier: LGPL-2.1-or-later */
#ifndef SMOOTH_NVFRUC_H
#define SMOOTH_NVFRUC_H

#include <stdbool.h>
#include <stdint.h>

#include "engine.h"

typedef struct nvfruc nvfruc_t;

/* Attempts to load NvOFFRUC and initialize a CUDA NV12 session.
 * Returns NULL if unavailable, unsupported, or incompatible (e.g. non-8-bit,
 * HDR/color grading active, odd dimensions, or missing library files).
 * When verbose is true, logs why loading failed. */
nvfruc_t *nvfruc_new(const struct engine_config *cfg, bool verbose);
void nvfruc_delete(nvfruc_t *);

/* Mirrors engine_process(): pushes "in" (may be NULL to reuse current pair)
 * and writes count frames at times[0..count-1] into out[]. */
bool nvfruc_process(nvfruc_t *, const struct engine_frame *in, int count,
                    const float *times, const struct engine_frame *out);

double nvfruc_last_ms(const nvfruc_t *);
const char *nvfruc_device(const nvfruc_t *);
const char *nvfruc_backend(const nvfruc_t *);

#endif
