/* Finds scene cuts and repeated pictures on a coarse sampling of the luma.
 * SPDX-License-Identifier: LGPL-2.1-or-later */
#ifndef SMOOTH_ANALYSIS_H
#define SMOOTH_ANALYSIS_H

#include <stdbool.h>
#include <stdint.h>

typedef struct analysis analysis_t;

enum change { CHANGE_MOTION, CHANGE_REPEAT, CHANGE_CUT };

/* msb: 16-bit samples with the value in the high bits */
analysis_t *analysis_new(int width, int height, int bits, bool msb);
void analysis_delete(analysis_t *);
void analysis_reset(analysis_t *);

/* Compares a picture with the last one that was not a repeat. tolerant also
 * accepts copies that compression has altered slightly. */
enum change analysis_push(analysis_t *, const uint8_t *luma, int pitch,
                          bool tolerant);
#endif
