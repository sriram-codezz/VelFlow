/* Checks HDR conversion against values worked out separately, decoding the
 * output the way VLC's display does. Prints one line per patch. */
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "../src/core/engine.h"

enum { W = 64, H = 64 };
static int failures;

static double pq(double nits)
{
    double p = pow(nits / 10000, 0.1593017578125);
    return pow((0.8359375 + 18.8515625 * p) / (1 + 18.6875 * p), 78.84375);
}
static double hlg(double e) /* scene light 0..1 */
{
    return e <= 1 / 12. ? sqrt(3 * e) : 0.17883277 * log(12 * e - 0.28466892) + 0.55991073;
}

/* rgb: signal in BT.2020. out: displayed RGB, 0..1 */
static void convert(engine_t *e, const double rgb[3], double out[3])
{
    static uint16_t in[W * H * 3 / 2], res[W * H * 3 / 2];
    const double y = .2627 * rgb[0] + .678 * rgb[1] + .0593 * rgb[2];
    const double u = (rgb[2] - y) / 1.8814, v = (rgb[0] - y) / 1.4746;
    for (int i = 0; i < W * H; i++)     in[i] = lrint((219 * y + 16) * 4);
    for (int i = 0; i < W * H / 4; i++) in[W * H + i] = lrint((224 * u + 128) * 4);
    for (int i = 0; i < W * H / 4; i++) in[W * H * 5 / 4 + i] = lrint((224 * v + 128) * 4);
#define F(b) { { (uint8_t *)b, (uint8_t *)(b + W * H), (uint8_t *)(b + W * H * 5 / 4) }, { W * 2, W, W } }
    const struct engine_frame fi = F(in), fo = F(res);
    const float t = 1;
    if (!engine_process(e, &fi, 1, &t, &fo))
        exit(1);
    const int c = W * H / 2 + W / 2, k = W * H / 8 + W / 4;
    const double Y = (res[c] / 4. - 16) / 219;
    const double U = (res[W * H + k] / 4. - 128) / 224, V = (res[W * H * 5 / 4 + k] / 4. - 128) / 224;
    out[0] = Y + 1.4746 * V;
    out[2] = Y + 1.8814 * U;
    out[1] = (Y - .2627 * out[0] - .0593 * out[2]) / .678;
}

static void check(const char *name, const double got[3], const double want[3], double tol)
{
    bool ok = true;
    for (int i = 0; i < 3; i++)
        ok &= want == NULL || fabs(got[i] - want[i]) <= tol
            /* near black, where gamma is very steep, compare light */
           || (want[i] < .01 && pow(fmax(got[i], 0), 2.2) < .003);
    printf("%-26s %.3f %.3f %.3f", name, got[0], got[1], got[2]);
    if (want != NULL)
        printf("   expected %.3f %.3f %.3f  %s", want[0], want[1], want[2], ok ? "ok" : "WRONG");
    printf("\n");
    failures += !ok;
}

/* linear BT.709 at a given white level, as a BT.2020 PQ signal */
static void from709(const double c[3], double nits, double sig[3])
{
    static const double m[3][3] = { { .627404, .329283, .043313 },
                                    { .069097, .919540, .011362 },
                                    { .016391, .088013, .895595 } };
    for (int i = 0; i < 3; i++)
        sig[i] = pq(nits * (m[i][0] * c[0] + m[i][1] * c[1] + m[i][2] * c[2]));
}

static void run_all(bool interpolate)
{
    struct engine_config cfg = {
        .interpolate = interpolate,
        .width = W, .height = H, .bits = 10, .color = COLOR_PQ,
        .src_matrix = MATRIX_2020, .dst_matrix = MATRIX_2020,
        .peak = 1000, .target = 203, .exposure = 1, .contrast = 1, .saturation = 1,
    };
    engine_t *e = engine_new(&cfg);
    if (e == NULL)
        exit(1);
    printf("--- %s\n", interpolate ? "with interpolation" : "colour only");
    double got[3], sig[3], last = -1;
    char name[64];

    /* Below the knee, about 93 nits, brightness must be kept exactly */
    static const double grey[] = { 0, 1, 5, 20, 50, 90, 203, 500, 1000, 4000 };
    for (int i = 0; i < 10; i++)
    {
        sig[0] = sig[1] = sig[2] = pq(grey[i]);
        convert(e, sig, got);
        const double w = pow(grey[i] / 203, 1 / 2.2), want[3] = { w, w, w };
        snprintf(name, sizeof(name), "PQ grey %.0f nits", grey[i]);
        check(name, got, grey[i] <= 90 ? want : NULL, .012);
        failures += got[0] < last - .002 || got[0] > 1.005
                 || fabs(got[0] - got[1]) > .01 || fabs(got[2] - got[1]) > .01;
        last = got[0];
    }
    if (last < .99) { printf("peak does not reach white\n"); failures++; }

    static const double colours[][3] = { { 1, 0, 0 }, { 0, 1, 0 }, { 0, 0, 1 }, { .8, .5, .3 } };
    for (int i = 0; i < 4; i++)
    {
        double want[3];
        from709(colours[i], 60, sig);
        convert(e, sig, got);
        for (int k = 0; k < 3; k++)
            want[k] = pow(colours[i][k] * 60 / 203, 1 / 2.2);
        snprintf(name, sizeof(name), "PQ 709 colour %d, 60 nits", i + 1);
        check(name, got, want, .015);
    }
    static const double wide[3][3] = { { 1, 0, 0 }, { 0, 1, 0 }, { 0, 0, 1 } };
    for (int i = 0; i < 3; i++) /* outside BT.709: must stay in range, hue kept */
    {
        for (int k = 0; k < 3; k++)
            sig[k] = wide[i][k] * pq(600);
        convert(e, sig, got);
        snprintf(name, sizeof(name), "PQ 2020 primary %d", i + 1);
        check(name, got, NULL, 0);
        for (int k = 0; k < 3; k++)
            failures += got[k] < -.02 || got[k] > 1.02 || got[k] > got[i] + .001;
    }
    engine_delete(e);

    cfg.color = COLOR_HLG;
    e = engine_new(&cfg);
    static const double scene[] = { .01, .05, .1 };
    for (int i = 0; i < 3; i++)
    {
        sig[0] = sig[1] = sig[2] = hlg(scene[i]);
        convert(e, sig, got);
        const double nits = 1000 * pow(scene[i], 1.2), w = pow(nits / 203, 1 / 2.2);
        const double want[3] = { w, w, w };
        snprintf(name, sizeof(name), "HLG grey %.0f nits", nits);
        check(name, got, want, .012);
    }
    engine_delete(e);

    /* Neutral grading must leave SDR alone */
    cfg.color = COLOR_SDR;
    e = engine_new(&cfg);
    static const double sdr[][3] = { { .5, .5, .5 }, { .9, .2, .1 }, { .1, .3, .8 } };
    for (int i = 0; i < 3; i++)
    {
        convert(e, sdr[i], got);
        check("SDR, neutral settings", got, sdr[i], .012);
    }
    engine_delete(e);
}

int main(void)
{
    run_all(false);
    run_all(true);
    printf("%s\n", failures ? "FAILED" : "all passed");
    return failures != 0;
}
