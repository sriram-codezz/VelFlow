/* See analysis.h.
 * SPDX-License-Identifier: LGPL-2.1-or-later */
#include <stdlib.h>
#include <string.h>

#include "analysis.h"

#define STEP  4   /* sample every 4th pixel of every 4th line */
#define BLOCK 16  /* samples per block side: 64x64 pixels */
#define BINS  32

struct analysis
{
    int w, h, bps, shift;
    bool valid;
    uint8_t *last, *now;
    int hist[BINS];
    float motion;        /* size of recent changes */
    unsigned *block;     /* one row of block sums */
};

analysis_t *analysis_new(int width, int height, int bits, bool msb)
{
    analysis_t *a = calloc(1, sizeof(*a));
    if (a == NULL)
        return NULL;
    a->w = width / STEP;
    a->h = height / STEP;
    a->bps = bits > 8 ? 2 : 1;
    a->shift = msb ? 8 : bits - 8;
    a->last = malloc((size_t)a->w * a->h);
    a->now = malloc((size_t)a->w * a->h);
    a->block = malloc((a->w / BLOCK + 1) * sizeof(*a->block));
    if (a->last == NULL || a->now == NULL || a->block == NULL)
    {
        analysis_delete(a);
        return NULL;
    }
    return a;
}

void analysis_delete(analysis_t *a)
{
    if (a == NULL)
        return;
    free(a->last);
    free(a->now);
    free(a->block);
    free(a);
}

void analysis_reset(analysis_t *a) 
{
    a->valid = false;
    a->motion = 0;
}

enum change analysis_push(analysis_t *a, const uint8_t *luma, int pitch,
                          bool tolerant)
{
    int hist[BINS] = { 0 };
    const int bw = a->w / BLOCK + 1;
    uint64_t sum = 0;
    float worst = 0;
    int changed_blocks = 0, total_blocks = 0;

    for (int y = 0; y < a->h; y++)
    {
        const uint8_t *src = luma + (size_t)y * STEP * pitch;
        uint8_t *now = a->now + (size_t)y * a->w;
        const uint8_t *last = a->last + (size_t)y * a->w;

        if (a->bps == 2)
            for (int x = 0; x < a->w; x++)
                now[x] = ((const uint16_t *)src)[x * STEP] >> a->shift;
        else
            for (int x = 0; x < a->w; x++)
                now[x] = src[x * STEP];

        if (y % BLOCK == 0)
            memset(a->block, 0, bw * sizeof(*a->block));
        for (int x = 0; x < a->w; x++)
        {
            hist[now[x] >> 3]++;
            a->block[x / BLOCK] += abs(now[x] - last[x]);
        }
        if (y % BLOCK == BLOCK - 1 || y == a->h - 1)
            for (int b = 0; b < bw; b++)
            {
                const int cols = b < bw - 1 ? BLOCK : a->w % BLOCK;
                if (cols == 0)
                    continue;
                const float mean = (float)a->block[b] / (cols * (y % BLOCK + 1));
                if (mean > worst)
                    worst = mean;
                if (mean > 28.0f)
                    changed_blocks++;
                total_blocks++;
                sum += a->block[b];
            }
    }

    enum change result = CHANGE_MOTION;
    if (a->valid)
    {
        const float n = (float)a->w * a->h, mad = sum / n;
        int moved = 0;
        for (int i = 0; i < BINS; i++)
            moved += abs(hist[i] - a->hist[i]);
        const float spread = moved / (2 * n);
        const float frac = total_blocks > 0 ? (float)changed_blocks / total_blocks : 0.f;

        /* A logo may keep moving over repeated drawings, so also accept a
         * change that is tiny next to the recent ones. */
        if (worst < (tolerant ? 2.0f : 0.25f)
         || (tolerant && mad < 0.5f && mad < a->motion * 0.2f))
        {
            a->motion *= 0.8f;
            return CHANGE_REPEAT; /* keep comparing with the original */
        }
        if ((mad > 12 && spread > 0.35f) || mad > 45 || frac > 0.65f)
            result = CHANGE_CUT;
        else
            a->motion = mad;
    }
    a->valid = true;
    memcpy(a->hist, hist, sizeof(hist));
    uint8_t *t = a->last;
    a->last = a->now;
    a->now = t;
    return result;
}
