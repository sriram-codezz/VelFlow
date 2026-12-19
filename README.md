# Smooth motion and HDR for VLC

A plug-and-play plugin for VLC 3.0.x that runs entirely on your own computer:

- **Motion interpolation** up to 120 fps, matched to your screen's refresh rate
- **HDR to SDR conversion** (HDR10 and HLG), so HDR videos no longer look washed out
- **Picture controls**: an optional "HDR look", contrast, saturation and shadows

This is an independent project, not affiliated with or endorsed by VideoLAN.

## Quick Start (Plug-and-Play)

### Requirements

- **VLC Media Player 3.0.x** (64-bit)
- **A GPU with Vulkan drivers** (MoltenVK on macOS). Without one, videos play normally, unchanged.

### 1. Download

Download the package for your operating system from the **Releases** page:

| Platform | Package |
|---|---|
| **Windows (64-bit)** | `vlc-smooth-hdr-windows-x64.zip` |
| **macOS (Apple Silicon)** | `vlc-smooth-hdr-macos-arm64.tar.gz` |
| **Linux (64-bit)** | `vlc-smooth-hdr-linux-x64.tar.gz` |

You can optionally verify the download against `SHA256SUMS.txt`.

### 2. Install (or Run Portably)

Extract the downloaded archive, then choose **Install** (recommended) or **Portable** (zero-install):

#### Windows
- **Install:** Double-click `install.bat`. After that, just open any video in VLC normally. (To remove later, double-click `uninstall.bat`.)
- **Portable (no install):** Drag and drop any video file onto `play.bat`, or run `play.bat video.mkv`.

#### macOS
- **Install:** Double-click `install.command`. After that, just open any video in VLC normally. (To remove later, double-click `uninstall.command`.)
- **Portable (no install):** Run `./play.sh video.mkv` from the extracted folder.

#### Linux
- **Install:** Run `./install.sh` from the extracted folder. After that, just open any video in VLC normally. (To remove later, run `./uninstall.sh`.)
- **Portable (no install):** Run `./play.sh video.mkv` from the extracted folder.

### 3. Adjusting Settings in VLC

Once installed, you can fine-tune the plugin directly in VLC:

**Tools → Preferences → Show settings: All → Video → Filters → Smooth**

- For 4K (`2160p`) motion smoothing on strong GPUs, set **Largest video height to smooth** to `2160`.

## Portable Launcher & Options

The portable launchers (`play.bat` on Windows, `play.sh` on Linux/macOS, and `play.ps1` in a Windows source checkout) start VLC with the plugin without installing anything:

```sh
./play.sh video.mkv
./play.sh --anime cartoon.mp4    # skips repeated drawings
./play.sh --look video.mkv       # more contrast and colour for non-HDR videos
./play.sh --debug video.mkv      # shows what the plugin is doing
```

On Windows (release package):

```bat
play.bat video.mkv
play.bat --anime cartoon.mp4
play.bat --look video.mkv
play.bat --debug video.mkv
```

On Windows PowerShell (source checkout):

```powershell
.\play.ps1 video.mkv
.\play.ps1 --anime cartoon.mp4
.\play.ps1 --look video.mkv
.\play.ps1 --debug video.mkv
```

Extra VLC options can follow the video name:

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

## Build from source

### Linux (Ubuntu, Linux Mint, Debian)

```sh
sudo apt install build-essential cmake ninja-build pkg-config libvlccore-dev libvulkan-dev glslang-tools
cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build
```

(The legacy `make` target also continues to work on Linux.)

### Windows (MSYS2 MinGW-w64)

1. Install MSYS2 (`MINGW64` shell) packages:
   ```sh
   pacman -S mingw-w64-x86_64-gcc mingw-w64-x86_64-cmake mingw-w64-x86_64-ninja \
             mingw-w64-x86_64-glslang mingw-w64-x86_64-vulkan-headers
   ```
2. Download the VLC 3.0.x Windows `.7z` archive from VideoLAN and extract its `sdk/` folder.
3. Configure and build:
   ```sh
   cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DVLC_SDK_DIR=C:/path/to/vlc-3.0.x/sdk
   cmake --build build
   ```
   This produces `build/plugins/libsmooth_plugin.dll`.

### macOS

```sh
brew install cmake ninja glslang vulkan-headers
brew install --cask vlc
# Provide VLC 3.0.x headers (from VLC source tarball's include/ directory):
cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DVLC_INCLUDE_DIR=/path/to/vlc-3.0.x/include \
  -DVLC_CORE_LIB=/Applications/VLC.app/Contents/MacOS/lib/libvlccore.dylib
cmake --build build
```

## How it works

VLC 3 lets only two kinds of filter output extra pictures. The plugin registers
under the name of one of them, `postproc`, and hands over to VLC's own version when
disabled. The work is done in Vulkan compute shaders: a hierarchical block search
finds the motion between two pictures, which are then warped and blended. HDR
conversion uses the ITU-R BT.2390 tone curve.

## Tests

```sh
make check      # HDR conversion against separately calculated values
make quality    # builds build/quality, which measures interpolation quality
VLC_PLUGIN_PATH=build/plugins tests/playback.py VIDEO -- --video-filter=postproc
```

## Reporting problems

Please include your GPU, VLC version, the video's resolution and frame rate, and the
output of `./play.sh --debug` (or `play.bat --debug` on Windows). Remove any private
file names first.

## Licence

[LGPL-2.1-or-later](LICENSE)
