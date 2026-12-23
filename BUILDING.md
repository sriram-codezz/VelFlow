# Building VelFlow from Source (Developers)

End users do **not** need this file — download the ready-to-run packages from the **Releases** page instead.

## Project Structure

- `vlc-plugin/` — Native C11 + Vulkan compute shader plugin for VLC 3.0.x (`libvelflow_plugin.{dll,so,dylib}`)
- `yt-extension/` — Zero-build Manifest V3 browser extension for Chrome, Edge, Brave, and Firefox

---

## Building `vlc-plugin`

### Linux (Ubuntu / Debian / Mint)

```sh
sudo apt install build-essential cmake ninja-build pkg-config libvlccore-dev libvulkan-dev glslang-tools
cmake -S vlc-plugin -B vlc-plugin/build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build vlc-plugin/build
```

### Windows (MSYS2 MinGW-w64)

1. Install packages in an MSYS2 `MINGW64` shell:
   ```sh
   pacman -S mingw-w64-x86_64-gcc mingw-w64-x86_64-cmake mingw-w64-x86_64-ninja \
             mingw-w64-x86_64-glslang mingw-w64-x86_64-vulkan-headers p7zip
   ```
2. Extract `sdk/` from the official VLC 3.0.x 64-bit `.7z` archive from VideoLAN.
3. Configure and build:
   ```sh
   cmake -S vlc-plugin -B vlc-plugin/build -G Ninja -DCMAKE_BUILD_TYPE=Release \
     -DVLC_SDK_DIR=/path/to/vlc-3.0.x/sdk
   cmake --build vlc-plugin/build
   ```

### macOS (Apple Silicon & Intel)

```sh
brew install cmake ninja glslang vulkan-headers
brew install --cask vlc
# Provide VLC 3.0.x headers from the VLC source tarball:
cmake -S vlc-plugin -B vlc-plugin/build -G Ninja -DCMAKE_BUILD_TYPE=Release \
  -DVLC_INCLUDE_DIR=/path/to/vlc-3.0.x/include \
  -DVLC_CORE_LIB=/Applications/VLC.app/Contents/MacOS/lib/libvlccore.dylib
cmake --build vlc-plugin/build
```

## Running Tests

```sh
# HDR/SDR color accuracy test (requires Vulkan GPU)
./vlc-plugin/build/color

# Interpolation quality & benchmark tool
ffmpeg -i clip.mp4 -f rawvideo -pix_fmt yuv420p - | ./vlc-plugin/build/quality WIDTH HEIGHT
```

## Working on `yt-extension`

No build step is required — load `yt-extension/` directly via **Load unpacked** in `chrome://extensions` (or `about:debugging` in Firefox) and reload the extension after editing files.
