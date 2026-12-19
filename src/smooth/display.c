/* Screen refresh rate.
 * SPDX-License-Identifier: LGPL-2.1-or-later */
#include "display.h"

#if defined(_WIN32)
# include <windows.h>

int display_refresh_rate(void)
{
    DEVMODEW mode = { .dmSize = sizeof(mode) };
    if (!EnumDisplaySettingsW(NULL, ENUM_CURRENT_SETTINGS, &mode))
        return 0;
    /* 0 and 1 mean "hardware default" */
    return mode.dmDisplayFrequency > 1 ? (int)mode.dmDisplayFrequency : 0;
}

#elif defined(__APPLE__)
# include <CoreGraphics/CoreGraphics.h>

int display_refresh_rate(void)
{
    CGDisplayModeRef mode = CGDisplayCopyDisplayMode(CGMainDisplayID());
    if (mode == NULL)
        return 0;
    const double rate = CGDisplayModeGetRefreshRate(mode);
    CGDisplayModeRelease(mode);
    return (int)(rate + 0.5); /* 0 on some built-in screens */
}

#else
# include <dlfcn.h>
# include <stddef.h>

/* X11, which XWayland also provides. Loaded at run time so that the plugin
 * works without it. */
int display_refresh_rate(void)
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
    return rate;
}
#endif
