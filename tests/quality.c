/* Measures interpolation quality and speed without VLC.
 *
 *   ffmpeg ... -f rawvideo -pix_fmt yuv420p - | quality WIDTH HEIGHT [OUT.yuv]
 *
 * With BENCH=N in the environment it only measures speed: 25 source pictures
 * a second, as in playback, with N added pictures each.
 *
 * Otherwise it drops every other picture, rebuilds it from its neighbours and
 * compares it with the original. "blend" averages the neighbours, "repeat" shows the
 * previous one again. PSNR is on luma: higher is better.
 */
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#ifdef _WIN32
# ifndef WIN32_LEAN_AND_MEAN
#  define WIN32_LEAN_AND_MEAN
# endif
# include <fcntl.h>
# include <io.h>
# include <windows.h>
static void sleep_ms(double ms) { if (ms > 0) Sleep((DWORD)ms); }
#else
# include <unistd.h>
static void sleep_ms(double ms) { if (ms > 0) usleep((useconds_t)(ms * 1000.0)); }
#endif

#include "../src/core/engine.h"

static void print_log(void *opaque, const char *msg) { fprintf(stderr, "%s\n", msg); }

static double mse(const uint8_t *a, const uint8_t *b, size_t n)
{
    double s = 0;
    for (size_t i = 0; i < n; i++)
        s += (a[i] - b[i]) * (a[i] - b[i]);
    return s / n;
}

static double psnr(double m) { return m < 1e-3 ? 78.1 : 10 * log10(65025 / m); }

static int cmp(const void *a, const void *b)
{
    double x = *(const double *)a, y = *(const double *)b;
    return (x > y) - (x < y);
}

int main(int argc, char **argv)
{
#ifdef _WIN32
    _setmode(_fileno(stdin), _O_BINARY);
#endif
    if (argc < 3)
        return 2;
    const int w = atoi(argv[1]), h = atoi(argv[2]);
    const size_t luma = (size_t)w * h, size = luma * 3 / 2;
    FILE *dump = argc > 3 ? fopen(argv[3], "wb") : NULL;
    struct engine_config cfg = {
        .width = w, .height = h, .bits = 8, .interpolate = true,
        .peak = 1000, .target = 203, .exposure = 1, .contrast = 1,
        .saturation = 1, .log = print_log,
        .drawn = getenv("DRAWN") != NULL,
    };
    engine_t *e = engine_new(&cfg);
    if (e == NULL)
        return 1;

    engine_set_fast(e, getenv("FAST") != NULL);
    uint8_t *f[3], *got = malloc(size), *copy = malloc(size), *mix = malloc(luma);
    for (int i = 0; i < 3; i++)
        f[i] = malloc(size);
#define FRAME(p) (struct engine_frame){ { p, p + luma, p + luma * 5 / 4 }, { w, w / 2, w / 2 } }

    if (fread(f[0], 1, size, stdin) != size)
        return 1;
    engine_process(e, &FRAME(f[0]), 0, NULL, NULL);

    static double ms[100000];
    if (getenv("BENCH") != NULL)
    {
        const int added = atoi(getenv("BENCH"));
        float t[ENGINE_MAX_OUT];
        struct engine_frame out[ENGINE_MAX_OUT];
        if (added < 0 || added >= ENGINE_MAX_OUT)
            return 2;
        for (int i = 0; i <= added; i++)
        {
            t[i] = (i + 1.f) / (added + 1);
            out[i] = FRAME(got);
        }
        int n = 0;
        while (n < 100000 && fread(f[1], 1, size, stdin) == size)
        {
            if (!engine_process(e, &FRAME(f[1]), added + 1, t, out))
                return 1;
            ms[n++] = engine_last_ms(e);
            if (ms[n - 1] < 40)
                sleep_ms(40 - ms[n - 1]);
        }
        qsort(ms, n, sizeof(ms[0]), cmp);
        printf("%dx%d +%d: median %.1f ms, 95%% %.1f ms\n", w, h, added,
               ms[n / 2], ms[n * 95 / 100]);
        engine_delete(e);
        return 0;
    }

    double sum[3] = { 0 }, worst_gain = 1e9;
    int n = 0, wins = 0, moving = 0, copy_errors = 0;
    while (fread(f[1], 1, size, stdin) == size && fread(f[2], 1, size, stdin) == size
        && n < 100000)
    {
        const float t[2] = { 0.5f, 1.f };
        const struct engine_frame out[2] = { FRAME(got), FRAME(copy) };
        if (!engine_process(e, &FRAME(f[2]), 2, t, out))
        {
            fprintf(stderr, "engine failed\n");
            return 1;
        }
        ms[n++] = engine_last_ms(e);
        copy_errors += memcmp(copy, f[2], size) != 0;
        if (dump != NULL)
            fwrite(got, 1, size, dump);

        for (size_t i = 0; i < luma; i++)
            mix[i] = (f[0][i] + f[2][i] + 1) / 2;
        double rep = psnr(mse(f[0], f[1], luma));
        if (rep < 45) /* pictures with real movement */
        {
            double a = psnr(mse(got, f[1], luma)), b = psnr(mse(mix, f[1], luma));
            sum[0] += a; sum[1] += b; sum[2] += rep;
            moving++;
            wins += a > b;
            if (a - b < worst_gain)
                worst_gain = a - b;
        }
        uint8_t *x = f[0]; f[0] = f[2]; f[2] = x;
    }
    qsort(ms, n, sizeof(ms[0]), cmp);
    printf("%s, %dx%d, %d rebuilt, %d with movement\n", engine_device(e), w, h, n, moving);
    if (moving)
        printf("PSNR: motion %.2f  blend %.2f  repeat %.2f dB; beats blend in %d%%, worst %+.1f dB\n",
               sum[0] / moving, sum[1] / moving, sum[2] / moving,
               100 * wins / moving, worst_gain);
    if (n)
        printf("time for 2 outputs: median %.1f ms, 95%% %.1f ms; source copies altered: %d\n",
               ms[n / 2], ms[n * 95 / 100], copy_errors);
    if (dump != NULL)
        fclose(dump);
    engine_delete(e);
    return 0;
}
