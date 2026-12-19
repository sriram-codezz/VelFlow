# Smooth motion and HDR for VLC

A plugin for VLC 3.0.x that runs entirely on your own computer:

- **Motion interpolation** up to 120 fps, matched to your screen's refresh rate
- **HDR to SDR conversion** (HDR10 and HLG), so HDR videos no longer look washed out
- **Picture controls**: an optional "HDR look", contrast, saturation and shadows

> **Early alpha.** Tested on one Linux laptop (Linux Mint 22.3, VLC 3.0.20, AMD
> Radeon 610M). Windows and macOS are planned but not supported yet. There is no
> installer yet.

This is an independent project, not affiliated with or endorsed by VideoLAN.

## Requirements

- Linux with VLC 3.0.x
- A GPU with a Vulkan driver. Without one, videos play normally, unchanged.

## Build

On Ubuntu, Linux Mint or Debian:

```
sudo apt install build-essential pkg-config libvlccore-dev libvulkan-dev glslang-tools
make
```

## Use

`play.sh` starts VLC with the plugin. It installs nothing and works from any folder:

```
./play.sh video.mkv
./play.sh --anime cartoon.mp4    # skips repeated drawings
./play.sh --look video.mkv       # more contrast and colour for non-HDR videos
./play.sh --debug video.mkv      # shows what the plugin is doing
```

VLC options can follow the video name:

| Option | Default | Meaning |
|---|---|---|
| `--smooth-motion` | `motion` | `motion`, `anime` or `off` |
| `--smooth-fps` | `0` | Target frame rate, up to 120. 0 matches the screen |
| `--smooth-max-height` | `1440` | Taller videos are not smoothed |
| `--smooth-hdr`, `--no-smooth-hdr` | on | Convert HDR to SDR |
| `--smooth-hdr-white` | `203` | SDR white level in nits. Lower is brighter |
| `--smooth-hdr-peak` | `0` | HDR peak in nits. 0 reads it from the video |
| `--smooth-exposure` | `1.0` | Brightness before HDR conversion |
| `--smooth-look` | `0.0` | HDR look for normal videos, 0 to 1 |
| `--smooth-contrast`, `--smooth-saturation` | `1.0` | 1 is neutral |
| `--smooth-shadows` | `0.0` | Lifts dark areas, 0 to 1 |

## Known limits

- Very fast movement can leave small specks or torn edges for a moment.
- If the GPU cannot keep up, quality drops, then smoothing turns off for that video.
- Smoothing uses software decoding, which needs more CPU.
- The video is shown about 20 ms late, or about 60 ms in anime mode, where
  `play.sh` delays the sound to match.
- Only 4:2:0 video, 8 or 10 bits. Dolby Vision and HDR10+ metadata are ignored.

## How it works

VLC 3 lets only two kinds of filter output extra pictures. The plugin registers
under the name of one of them, `postproc`, and hands over to VLC's own version when
disabled. The work is done in Vulkan compute shaders: a hierarchical block search
finds the motion between two pictures, which are then warped and blended. HDR
conversion uses the ITU-R BT.2390 tone curve.

## Tests

```
make check      # HDR conversion against separately calculated values
make quality    # builds build/quality, which measures interpolation quality
VLC_PLUGIN_PATH=build/plugins tests/playback.py VIDEO -- --video-filter=postproc
```

## Reporting problems

Please include your GPU, VLC version, the video's resolution and frame rate, and the
output of `./play.sh --debug`. Remove any private file names first.

## Licence

[LGPL-2.1-or-later](LICENSE)
