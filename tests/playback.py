#!/usr/bin/env python3
"""Plays a clip in VLC and reports VLC's own displayed/lost frame counters.

Usage: playback.py CLIP [--seconds N] [--scenario play|seek|pause] [--hw]
                   [-- VLC_ARGS]

Set VLC_PLUGIN_PATH to the folder holding the plugins under test.
"""
import argparse
import ctypes as C
import os
import sys
import time


class Stats(C.Structure):
    _fields_ = [
        ("read_bytes", C.c_int), ("input_bitrate", C.c_float),
        ("demux_read_bytes", C.c_int), ("demux_bitrate", C.c_float),
        ("demux_corrupted", C.c_int), ("demux_discontinuity", C.c_int),
        ("decoded_video", C.c_int), ("decoded_audio", C.c_int),
        ("displayed", C.c_int), ("lost", C.c_int),
        ("played_abuffers", C.c_int), ("lost_abuffers", C.c_int),
        ("sent_packets", C.c_int), ("sent_bytes", C.c_int),
        ("send_bitrate", C.c_float),
    ]


def _load_libvlc():
    if sys.platform == "win32":
        candidates = []
        vlc_dir = os.environ.get("VLC_DIR")
        if vlc_dir:
            candidates.append(vlc_dir)
        for env in ("ProgramFiles", "ProgramFiles(x86)"):
            base = os.environ.get(env)
            if base:
                candidates.append(os.path.join(base, "VideoLAN", "VLC"))
        for d in candidates:
            dll = os.path.join(d, "libvlc.dll")
            if os.path.isfile(dll):
                if hasattr(os, "add_dll_directory"):
                    os.add_dll_directory(d)
                return C.CDLL(dll)
        return C.CDLL("libvlc.dll")
    if sys.platform == "darwin":
        for path in (
            "libvlc.5.dylib",
            "/Applications/VLC.app/Contents/MacOS/lib/libvlc.5.dylib",
        ):
            try:
                return C.CDLL(path)
            except OSError:
                pass
        return C.CDLL("libvlc.dylib")
    return C.CDLL("libvlc.so.5")


def load():
    v = _load_libvlc()
    p = C.c_void_p
    for name, res, args in [
        ("libvlc_new", p, [C.c_int, C.POINTER(C.c_char_p)]),
        ("libvlc_media_new_path", p, [p, C.c_char_p]),
        ("libvlc_media_add_option", None, [p, C.c_char_p]),
        ("libvlc_media_player_new_from_media", p, [p]),
        ("libvlc_media_player_play", C.c_int, [p]),
        ("libvlc_media_player_stop", None, [p]),
        ("libvlc_media_player_set_pause", None, [p, C.c_int]),
        ("libvlc_media_player_get_time", C.c_int64, [p]),
        ("libvlc_media_player_set_time", None, [p, C.c_int64]),
        ("libvlc_media_get_stats", C.c_int, [p, C.POINTER(Stats)]),
        ("libvlc_media_player_release", None, [p]),
        ("libvlc_media_release", None, [p]),
        ("libvlc_release", None, [p]),
    ]:
        f = getattr(v, name)
        f.restype, f.argtypes = res, args
    return v


def main():
    argv = sys.argv[1:]
    extra = []
    if "--" in argv:
        i = argv.index("--")
        argv, extra = argv[:i], argv[i + 1:]
    ap = argparse.ArgumentParser()
    ap.add_argument("clip")
    ap.add_argument("--seconds", type=float, default=8)
    ap.add_argument("--scenario", choices=["play", "seek", "pause"],
                    default="play")
    ap.add_argument("--hw", action="store_true",
                    help="allow hardware decoding")
    o = ap.parse_args(argv)

    v = load()
    args = [b"--no-video-title-show", b"--stats", b"--no-osd"] + [a.encode() for a in extra]
    inst = v.libvlc_new(len(args), (C.c_char_p * len(args))(*args))
    if not inst:
        sys.exit("libvlc_new failed")
    media = v.libvlc_media_new_path(inst, o.clip.encode())
    # libvlc's player hides the instance-wide avcodec-hw value, so set it here.
    if not o.hw:
        v.libvlc_media_add_option(media, b":avcodec-hw=none")
    player = v.libvlc_media_player_new_from_media(media)

    def snap():
        s = Stats()
        v.libvlc_media_get_stats(media, C.byref(s))
        return time.monotonic(), s, v.libvlc_media_player_get_time(player)

    def measure(label, seconds):
        time.sleep(1.5)  # let startup or the seek settle
        t0, a, m0 = snap()
        time.sleep(seconds)
        t1, b, m1 = snap()
        dt = t1 - t0
        print(f"{label}: displayed {(b.displayed - a.displayed) / dt:.1f}/s, "
              f"decoded {(b.decoded_video - a.decoded_video) / dt:.1f}/s, "
              f"lost {b.lost - a.lost}, lost audio "
              f"{b.lost_abuffers - a.lost_abuffers}, "
              f"media speed {(m1 - m0) / 1000 / dt:.2f}x", flush=True)

    v.libvlc_media_player_play(player)
    if o.scenario == "play":
        measure("play", o.seconds)
    elif o.scenario == "seek":
        measure("before seek", 3)
        for target in (12000, 4000, 15000, 2000):
            v.libvlc_media_player_set_time(player, target)
            time.sleep(0.4)
        measure("after 4 seeks", 4)
    else:
        measure("before pause", 3)
        v.libvlc_media_player_set_pause(player, 1)
        time.sleep(0.5)
        m0 = v.libvlc_media_player_get_time(player)
        time.sleep(2)
        m1 = v.libvlc_media_player_get_time(player)
        print(f"paused: media moved {m1 - m0} ms", flush=True)
        v.libvlc_media_player_set_pause(player, 0)
        measure("after resume", 4)

    v.libvlc_media_player_stop(player)
    v.libvlc_media_player_release(player)
    v.libvlc_media_release(media)
    v.libvlc_release(inst)


if __name__ == "__main__":
    main()
