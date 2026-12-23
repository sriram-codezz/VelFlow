# VelFlow

**Razor-sharp HDR Glow & silky 60–120 fps motion** — built as a side-by-side suite for **VLC Media Player** and **YouTube**.

Inspired by Lord Murugan's *Vel* (sharpness & speed) and *Flow* (buttery high-frame-rate motion), VelFlow runs 100% locally on your own device with zero setup headaches.

| Project | Folder | What It Does |
|---|---|---|
| **VelFlow for VLC** | [`vlc-plugin/`](vlc-plugin/) | Native Vulkan GPU **motion interpolation up to 120 fps** + **HDR10/HLG to SDR** tone mapping + picture controls for VLC 3.0.x |
| **VelFlow for YouTube** | [`yt-extension/`](yt-extension/) | Browser extension (Chrome, Edge, Brave, Firefox) with live **HDR Glow, Anime Pop, Cinema & Vel Sharpness** + **1-click "Open in VLC"** bridge |

This is an independent project, not affiliated with or endorsed by VideoLAN or YouTube.

---

## 1. Quick Start — VelFlow for VLC (One-Time Setup)

### Requirements
- **VLC Media Player 3.0.x** (64-bit)
- **A GPU with Vulkan drivers** (on macOS, MoltenVK / Vulkan runtime). Without Vulkan, videos play normally, unchanged.

### Download & Install
Download the package for your OS from the **[Releases](../../releases/latest)** page and extract it:

| Platform | Download | One-Time Install | Uninstall | Portable (No Install) |
|---|---|---|---|---|
| **Windows (64-bit)** | `velflow-vlc-windows-x64.zip` | Close VLC, double-click `install.bat` | Double-click `uninstall.bat` | Drag any video onto `play.bat` |
| **macOS (Apple Silicon)** | `velflow-vlc-macos-arm64.tar.gz` | Double-click `install.command` | Double-click `uninstall.command` | `./play.sh video.mkv` |
| **macOS (Intel)** | `velflow-vlc-macos-x64.tar.gz` | Double-click `install.command` | Double-click `uninstall.command` | `./play.sh video.mkv` |
| **Linux (64-bit)** | `velflow-vlc-linux-x64.tar.gz` | Run `./install.sh` | Run `./uninstall.sh` | `./play.sh video.mkv` |

After installing once, **just open any video in VLC normally** — VelFlow runs automatically!

### Adjust Settings Inside VLC
- **Windows / Linux:** **Tools → Preferences → Show settings: All → Video → Filters → VelFlow**
- **macOS:** **VLC → Settings → Show All → Video → Filters → VelFlow**
- For **4K (`2160p`)** motion smoothing on strong GPUs, set **Largest video height to smooth** to `2160`.

---

## 2. Quick Start — VelFlow for YouTube (Browser Extension)

Enhance YouTube directly in your browser and hand off any video to VLC in one click:

1. Download **`velflow-yt-extension.zip`** from **[Releases](../../releases/latest)** and extract it.
2. **Chrome / Edge / Brave / Opera:**
   - Open `chrome://extensions` (or `edge://extensions` / `brave://extensions`).
   - Turn on **Developer mode** (top-right).
   - Click **Load unpacked** and select the extracted `velflow-yt-extension` folder.
3. **Firefox (109+):**
   - Open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on...** → pick `manifest.json`.

### Features on YouTube
- **Live GPU Presets:** `HDR Glow`, `Anime Pop`, `Cinema`, `Vivid`, plus custom sliders (`HDR Glow`, `Exposure`, `Contrast`, `Saturation`, `Shadow Lift`, `Vel Sharpness`).
- **Player Bar Controls:** Click the **Vel** icon in YouTube's player bar (or press **`Alt + V`**) to compare Before/After instantly.
- **1-Click "Open in VLC" Bridge:** Click the **VLC icon** in the YouTube player bar or extension popup to pause YouTube and open the exact timestamp in VLC with VelFlow 60–120 fps Vulkan smoothing (automatically registered by Windows `install.bat`).

---

## Portable CLI Options (VLC)

When using `play.bat` (Windows) or `./play.sh` (Linux/macOS):

| Option | Default | Meaning |
|---|---|---|
| `--smooth-motion` | `motion` | `motion`, `anime`, or `off` |
| `--smooth-fps` | `0` | Target frame rate, up to 120 (`0` matches your screen) |
| `--smooth-max-height` | `1440` | Taller videos are not smoothed (set `2160` for 4K) |
| `--smooth-hdr`, `--no-smooth-hdr` | on | Convert HDR10/HLG to SDR |
| `--smooth-hdr-white` | `203` | SDR white level in nits (lower is brighter) |
| `--smooth-look` | `0.0` | HDR look for normal SDR videos (`0` to `1`) |
| `--smooth-contrast`, `--smooth-saturation` | `1.0` | `1.0` is neutral |
| `--smooth-shadows` | `0.0` | Lifts dark areas (`0` to `1`) |

## Developers

Want to compile the VLC plugin from source or hack on the YouTube extension? See [BUILDING.md](BUILDING.md).

## Licence

[LGPL-2.1-or-later](LICENSE)
