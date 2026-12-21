# Building and Testing `vlc-smooth-hdr`

This guide is for developers who want to compile `vlc-smooth-hdr` from a source checkout, run the standalone Vulkan tests, or inspect how the plugin works.

End users should use the pre-built release packages described in [README.md](README.md).

## Build from source

### Prerequisites (all platforms)

- C11 compiler (`gcc` or `clang`)
- CMake 3.16+ (and Ninja or Make)
- `glslangValidator` (or `glslang`) to compile `shaders/*.comp` into SPIR-V headers
- Vulkan headers (`vulkan/vulkan.h`) — loaded dynamically at runtime via `VK_NO_PROTOTYPES`
- VLC 3.0.x plugin headers (`vlc_plugin.h`) and `libvlccore`

### Linux (Ubuntu, Linux Mint, Debian)

```sh
sudo apt install build-essential cmake ninja-build pkg-config libvlccore-dev libvulkan-dev glslang-tools
cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build
```

This produces `build/plugins/libsmooth_plugin.so`, `build/color`, and `build/quality`.

The legacy `Makefile` target also continues to work on Linux:

```sh
make
```

### Windows (MSYS2 MinGW-w64)

1. Install MSYS2 (`MINGW64` shell) packages:
   ```sh
   pacman -S mingw-w64-x86_64-gcc mingw-w64-x86_64-cmake mingw-w64-x86_64-ninja \
             mingw-w64-x86_64-glslang mingw-w64-x86_64-vulkan-headers
   ```
2. Download the VLC 3.0.x 64-bit Windows `.7z` archive from VideoLAN and extract its `sdk/` folder.
3. Configure and build:
   ```sh
   cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DVLC_SDK_DIR=C:/path/to/vlc-3.0.x/sdk
   cmake --build build
   ```
   This produces `build/plugins/libsmooth_plugin.dll`, `build/color.exe`, and `build/quality.exe`.

### macOS (Apple Silicon and Intel)

Install build dependencies via Homebrew and ensure VLC 3.0.x is installed in `/Applications/VLC.app`:

```sh
brew install cmake ninja glslang vulkan-headers molten-vk vulkan-loader
brew install --cask vlc
```

Provide VLC 3.0.x plugin headers (from the VLC 3.0.x source tarball's `include/` directory, plus generated `vlc_about.h` if needed) and link against `libvlccore.dylib`:

#### Apple Silicon (`arm64`)

```sh
cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DVLC_INCLUDE_DIR=/path/to/vlc-3.0.x/include \
  -DVLC_CORE_LIB=/Applications/VLC.app/Contents/MacOS/lib/libvlccore.dylib
cmake --build build
codesign --force --sign - build/plugins/libsmooth_plugin.dylib
```

#### Intel (`x86_64`)

When targeting Intel Macs (natively or cross-compiling from Apple Silicon), set `-DCMAKE_OSX_ARCHITECTURES=x86_64` and point `-DVLC_CORE_LIB` to an `x86_64` `libvlccore.dylib` (for example from `vlc-3.0.21-intel64.dmg`):

```sh
cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_OSX_ARCHITECTURES=x86_64 \
  -DVLC_INCLUDE_DIR=/path/to/vlc-3.0.x/include \
  -DVLC_CORE_LIB=/path/to/vlc-intel64/VLC.app/Contents/MacOS/lib/libvlccore.dylib
cmake --build build
codesign --force --sign - build/plugins/libsmooth_plugin.dylib
```

### CMake options

| Option / Variable | Default | Purpose |
|---|---|---|
| `BUILD_PLUGIN` | `ON` | Build `smooth_plugin` (`libsmooth_plugin.{so,dll,dylib}`) |
| `BUILD_TESTS` | `ON` | Build standalone `color` and `quality` executables |
| `VLC_SDK_DIR` | `""` | Path to VLC 3.0.x SDK directory containing `include/` and `lib/` |
| `VLC_INCLUDE_DIR` | `""` | Explicit path to VLC plugin headers (`vlc_plugin.h`) |
| `VLC_CORE_LIB` | `""` | Explicit path to `libvlccore` |

To build only the standalone Vulkan tests without VLC headers:

```sh
cmake -B build -G Ninja -DBUILD_PLUGIN=OFF
cmake --build build
```

## Running from a source checkout

Root launcher scripts (`./play.sh` on Linux/macOS and `.\play.ps1` on Windows PowerShell) load the compiled plugin directly from `build/plugins/` via `VLC_PLUGIN_PATH`:

```sh
# Linux / macOS
./play.sh video.mkv
./play.sh --anime cartoon.mp4
./play.sh --look video.mkv
./play.sh --debug video.mkv
```

```powershell
# Windows PowerShell
.\play.ps1 video.mkv
.\play.ps1 --anime cartoon.mp4
.\play.ps1 --look video.mkv
.\play.ps1 --debug video.mkv
```

## Tests

### Standalone Vulkan tests (needs a Vulkan GPU / MoltenVK)

With CMake / CTest:

```sh
ctest --test-dir build --output-on-failure
```

Or run the binaries directly:

```sh
./build/color     # HDR conversion tests against reference values (build/color.exe on Windows)
./build/quality   # Motion interpolation quality and speed benchmark
```

With the legacy `Makefile` on Linux:

```sh
make check        # Builds and runs build/color
make quality      # Builds build/quality
```

### VLC playback stats test

`tests/playback.py` exercises live libVLC playback and reports VLC's displayed and lost frame counters:

```sh
VLC_PLUGIN_PATH=build/plugins python3 tests/playback.py VIDEO -- --video-filter=postproc
```

## How it works

VLC 3.0.x places only two filter shortcuts — `deinterlace` and `postproc` — into its multi-output `"static"` video filter chain. The plugin registers under module name `smooth` with shortcut `postproc` (plus an `hw decoder` gate submodule `OpenHwGate` that disables hardware decoding when `postproc` is active so software 4:2:0 frames reach the filter), and delegates cleanly to VLC's own `postproc` fallback when motion/HDR processing is disabled or unavailable.

All video processing runs in Vulkan compute shaders (`shaders/*.comp`, compiled to SPIR-V headers via `glslangValidator`):
- A hierarchical block search estimates motion vectors between consecutive frames (`src/core/analysis.c`, `src/core/engine.c`).
- Intermediate frames are warped and blended to match the target or display refresh rate (`src/smooth/display.c`, `src/smooth/smooth.c`).
- HDR10 / HLG to SDR conversion uses the ITU-R BT.2390 tone-mapping curve with optional exposure, look, contrast, saturation, and shadow lift adjustments.
