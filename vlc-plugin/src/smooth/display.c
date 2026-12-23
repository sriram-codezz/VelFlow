/* Screen refresh rate.
 * SPDX-License-Identifier: LGPL-2.1-or-later */
#include "display.h"

#if defined(_WIN32)
# if !defined(_WIN32_WINNT) || _WIN32_WINNT < 0x0601
#  undef _WIN32_WINNT
#  define _WIN32_WINNT 0x0601
# endif
# include <stdbool.h>
# include <stdlib.h>
# include <wchar.h>
# include <windows.h>

static double query_display_config_rate(const wchar_t *target_dev)
{
    UINT32 path_count = 0, mode_count = 0;
    if (GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS,
                                    &path_count, &mode_count) != ERROR_SUCCESS
        || path_count == 0)
        return 0.0;

    DISPLAYCONFIG_PATH_INFO *paths = calloc(path_count, sizeof(*paths));
    DISPLAYCONFIG_MODE_INFO *modes = calloc(mode_count, sizeof(*modes));
    double rate = 0.0;

    if (paths != NULL && modes != NULL
        && QueryDisplayConfig(QDC_ONLY_ACTIVE_PATHS, &path_count, paths,
                              &mode_count, modes, NULL) == ERROR_SUCCESS)
    {
        double best = 0.0;
        for (UINT32 i = 0; i < path_count; i++)
        {
            const DISPLAYCONFIG_RATIONAL r = paths[i].targetInfo.refreshRate;
            if (r.Numerator == 0 || r.Denominator == 0)
                continue;
            const double hz = (double)r.Numerator / (double)r.Denominator;
            if (hz <= 1.0)
                continue;
            if (hz > best)
                best = hz;

            if (target_dev != NULL)
            {
                DISPLAYCONFIG_SOURCE_DEVICE_NAME src = {
                    .header = {
                        .type = DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME,
                        .size = sizeof(src),
                        .adapterId = paths[i].sourceInfo.adapterId,
                        .id = paths[i].sourceInfo.id,
                    },
                };
                if (DisplayConfigGetDeviceInfo(&src.header) == ERROR_SUCCESS
                    && wcscmp(src.viewGdiDeviceName, target_dev) == 0)
                {
                    rate = hz;
                    break;
                }
            }
        }
        if (rate <= 1.0)
            rate = best;
    }

    free(modes);
    free(paths);
    return rate;
}

double display_refresh_rate(void)
{
    MONITORINFOEXW mi = { .cbSize = sizeof(mi) };
    const wchar_t *dev = NULL;
    HMONITOR mon = MonitorFromWindow(GetForegroundWindow(),
                                     MONITOR_DEFAULTTOPRIMARY);
    if (mon != NULL && GetMonitorInfoW(mon, (MONITORINFO *)&mi))
        dev = mi.szDevice;

    const double exact = query_display_config_rate(dev);
    if (exact > 1.0)
        return exact;

    DEVMODEW mode = { .dmSize = sizeof(mode) };
    if (!EnumDisplaySettingsW(dev, ENUM_CURRENT_SETTINGS, &mode)
        && (dev == NULL || !EnumDisplaySettingsW(NULL, ENUM_CURRENT_SETTINGS, &mode)))
        return 0.0;
    /* 0 and 1 mean "hardware default" */
    return mode.dmDisplayFrequency > 1 ? (double)mode.dmDisplayFrequency : 0.0;
}

#elif defined(__APPLE__)
# include <CoreGraphics/CoreGraphics.h>

double display_refresh_rate(void)
{
    CGDisplayModeRef mode = CGDisplayCopyDisplayMode(CGMainDisplayID());
    if (mode == NULL)
        return 0.0;
    const double rate = CGDisplayModeGetRefreshRate(mode);
    CGDisplayModeRelease(mode);
    return rate > 1.0 ? rate : 0.0; /* 0 on some built-in screens */
}

#else
# include <dlfcn.h>
# include <stddef.h>

/* X11, which XWayland also provides. Loaded at run time so that the plugin
 * works without it. */
double display_refresh_rate(void)
{
    int rate = 0;
    void *x11 = dlopen("libX11.so.6", RTLD_NOW | RTLD_LOCAL);
    void *xrr = dlopen("libXrandr.so.2", RTLD_NOW | RTLD_LOCAL);
    if (x11 != NULL && xrr != NULL)
    {
        void *(*open)(const char *) = dlsym(x11, "XOpenDisplay");
        int (*close)(void *) = dlsym(x11, "XCloseDisplay");
        unsigned long (*root)(void *) = dlsym(x11, "XDefaultRootWindow");
        void *(*info)(void *, unsigned long) = dlsym(xrr, "XRRGetScreenInfo");
        short (*current)(void *) = dlsym(xrr, "XRRConfigCurrentRate");
        void (*release)(void *) = dlsym(xrr, "XRRFreeScreenConfigInfo");

        void *dpy = open && close && root && info && current && release
                  ? open(NULL) : NULL;
        if (dpy != NULL)
        {
            void *conf = info(dpy, root(dpy));
            if (conf != NULL)
            {
                rate = current(conf);
                release(conf);
            }
            close(dpy);
        }
    }
    if (xrr != NULL)
        dlclose(xrr);
    if (x11 != NULL)
        dlclose(x11);
    return (double)rate;
}
#endif
