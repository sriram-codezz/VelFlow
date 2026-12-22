# Smooth motion and HDR for VLC

A plug-and-play plugin for VLC 3.0.x that runs entirely on your own computer:

- **Motion interpolation** up to 240 fps (including 144 Hz and 165 Hz displays), matched to your screen's refresh rate
- **HDR to SDR conversion** (HDR10 and HLG), so HDR videos no longer look washed out
- **Picture controls**: an optional "HDR look", contrast, saturation and shadows

This is an independent project, not affiliated with or endorsed by VideoLAN.

## Quick Start (Plug-and-Play)

### Requirements

- **VLC Media Player 3.0.x** (64-bit)
- **A GPU with Vulkan drivers** (on macOS, install the MoltenVK / Vulkan runtime, e.g. `brew install molten-vk vulkan-loader`, or the LunarG Vulkan SDK). Without Vulkan, videos play normally, unchanged.

### 1. Download

Download the package for your operating system from the **Releases** page:

| Platform | Package |
|---|---|
| **Windows (64-bit)** | `vlc-smooth-hdr-windows-x64.zip` |
| **macOS (Apple Silicon)** | `vlc-smooth-hdr-macos-arm64.tar.gz` |
| **macOS (Intel)** | `vlc-smooth-hdr-macos-x64.tar.gz` |
| **Linux (64-bit)** | `vlc-smooth-hdr-linux-x64.tar.gz` |

You can optionally verify your download against `SHA256SUMS.txt` on the Releases page.

### 2. Install (or Run Portably)

Extract the downloaded archive, then choose **Install** (recommended) or **Portable** (zero-install):

#### Windows (64-bit)
- **Install:** Close VLC if it is running, then double-click `install.bat` (and approve the administrator prompt if shown). After that, just open any video in VLC normally. To remove later, close VLC and double-click `uninstall.bat`.
- **Portable (no install):** Drag and drop any video file onto `play.bat`, or run `play.bat video.mkv`.

#### macOS (Apple Silicon & Intel)
- **Install:** Double-click `install.command`. On first run, macOS Gatekeeper may block a downloaded script — right-click `install.command` → **Open** (or run `sh install.command` in Terminal). After installation, just open any video in VLC normally. To remove later, double-click `uninstall.command`.
  - *Note:* Installing a plugin inside `/Applications/VLC.app` modifies the signed VLC app bundle. If your macOS security policy prevents opening the modified `VLC.app`, run `uninstall.command` and use the portable launcher (`./play.sh`) instead.
- **Portable (no install):** Run `./play.sh video.mkv` from the extracted folder.

#### Linux (64-bit)
- **Install:** Open a terminal in the extracted folder and run:
  ```sh
  chmod +x install.sh uninstall.sh play.sh
  ./install.sh
  ```
  After that, just open any video in VLC normally. To remove later, run `./uninstall.sh`.
  - *Note:* Snap and Flatpak VLC packages run inside read-only sandboxes. If you use Snap or Flatpak VLC, use your distribution's native `vlc` package for installation or run the portable launcher (`./play.sh`) instead.
- **Portable (no install):** Run `./play.sh video.mkv` from the extracted folder.

### 3. Adjusting Settings in VLC

Once installed, you can fine-tune the plugin directly inside VLC:

- **Windows / Linux:** **Tools → Preferences → Show settings: All → Video → Filters → Smooth**
- **macOS:** **VLC → Settings → Show All → Video → Filters → Smooth**

For 4K (`2160p`) motion smoothing on strong GPUs, set **Largest video height to smooth** to `2160`.

## Portable Launcher & Options

The portable launchers (`play.bat` on Windows, `./play.sh` on macOS and Linux) start VLC with the plugin without modifying your VLC installation:

On Windows:

```bat
play.bat video.mkv
play.bat --anime cartoon.mp4
play.bat --look video.mkv
play.bat --debug video.mkv
```

On macOS and Linux:

```sh
./play.sh video.mkv
./play.sh --anime cartoon.mp4    # skips repeated drawings
./play.sh --look video.mkv       # more contrast and colour for non-HDR videos
./play.sh --debug video.mkv      # shows what the plugin is doing
```

Extra VLC options can follow the video name:

| Option | Default | Meaning |
|---|---|---|
| `--smooth-motion` | `motion` | `motion`, `anime` or `off` |
| `--smooth-fps` | `0` | Target frame rate, up to 240. 0 matches the screen |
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
- The video is shown about 33 ms late, or about 75 ms in anime mode, where
  `play.sh` and `play.bat` delay the sound to match.
- Only 4:2:0 video, 8 or 10 bits. Dolby Vision and HDR10+ metadata are ignored.

## Reporting problems

Please include your GPU, VLC version, the video's resolution and frame rate, and the
output of `play.bat --debug` (Windows) or `./play.sh --debug` (macOS/Linux) from
the release package. Remove any private file names first.

## Developers

For developers wanting to compile the plugin from source code or run the test suite, see [BUILDING.md](BUILDING.md).

## Licence

[LGPL-2.1-or-later](LICENSE)
