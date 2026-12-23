# VelFlow

**Razor-sharp HDR Glow & silky 60–120 fps motion** — a side-by-side suite for **YouTube** and **VLC Media Player**.

Inspired by Lord Murugan's *Vel* (sharpness & speed) and *Flow* (buttery high-frame-rate motion), VelFlow runs **100% locally** on your device — **zero coding, zero compilers, no MinGW or terminal setup**.

| What's Included | Folder | Highlights |
|---|---|---|
| **VelFlow for YouTube** | [`yt-extension/`](yt-extension/) | Live **HDR Glow, Anime Pop, Cinema, Vivid & Vel Sharpness** right inside YouTube + **1-click "Open in VLC"** button |
| **VelFlow for VLC** | [`vlc-plugin/`](vlc-plugin/) | Native Vulkan GPU **60–120 fps motion interpolation** + **HDR10/HLG to SDR** conversion for VLC 3.0.x |

> [!TIP]
> **Download everything ready-to-run from [Latest Releases](../../releases/latest)** — no building required.

---

## YouTube Extension — 30-Second Setup Guide

Enhance every YouTube video live in your browser (Chrome, Edge, Brave, Opera, or Firefox) with **zero extra tools**:

### Step 1: Download & Unzip
1. Go to the **[Releases Page](../../releases/latest)** and download **`velflow-yt-extension.zip`**.
2. **Right-click → Extract All** (Windows) or double-click to unzip (macOS/Linux).
   You will get a folder named `velflow-yt-extension` containing `manifest.json`.

### Step 2: Load Into Your Browser

#### Google Chrome / Brave / Opera
1. Open your browser's extensions page by typing this in the address bar:
   - **Chrome:** `chrome://extensions`
   - **Brave:** `brave://extensions`
   - **Opera:** `opera://extensions`
2. Turn **ON** the **Developer mode** toggle in the **top-right corner**.
3. Click **Load unpacked** (top-left).
4. Select the extracted **`velflow-yt-extension`** folder (the folder that contains `manifest.json`).
5. Click the **Extensions puzzle icon** in your browser toolbar and **Pin VelFlow** for 1-click access!

#### Microsoft Edge
1. Type `edge://extensions` in the address bar and press Enter.
2. Turn **ON** the **Developer mode** toggle in the **left sidebar**.
3. Click **Load unpacked** and select the extracted **`velflow-yt-extension`** folder.
4. Pin **VelFlow** to your toolbar.

#### Mozilla Firefox (109+)
1. Type `about:debugging#/runtime/this-firefox` in the address bar and press Enter.
2. Click **Load Temporary Add-on...**
3. Open the extracted **`velflow-yt-extension`** folder and select **`manifest.json`**.

### Step 3: Use It on Any YouTube Video
1. Open (or refresh) any YouTube video.
2. Look at the **YouTube player bar** (bottom-right controls):
   - **Vel icon** — click to toggle **VelFlow HDR Glow** ON/OFF instantly (or press **`Alt + V`** anytime to compare Before vs. After).
   - **VLC cone icon** — click to pause YouTube and launch the exact video timestamp in **VLC with 60–120 fps Vulkan smoothing** (requires the one-time VLC setup below).
3. Click the **VelFlow icon** in your browser toolbar to switch presets (**HDR Glow**, **Anime Pop**, **Cinema**, **Vivid**) or drag sliders live:
   - `HDR Glow` · `Exposure` · `Contrast` · `Saturation` · `Shadow Lift` · `Vel Sharpness`

> [!NOTE]
> The YouTube extension works completely **on its own** for live HDR Glow & sharpening. Installing the VLC plugin below is only needed if you also want the **1-click "Open in VLC" 60–120 fps motion interpolation** button.

---

## VLC Plugin — One-Time Setup Guide (60–120 fps + HDR)

### Requirements
- **VLC Media Player 3.0.x** (64-bit)
- **A GPU with Vulkan drivers** (on macOS, MoltenVK / Vulkan runtime). Without Vulkan, videos play normally, unchanged.

### Download & Install Once
Download the package for your OS from **[Releases](../../releases/latest)** and extract it:

| Platform | Download | One-Time Install | Uninstall | Portable (No Install) |
|---|---|---|---|---|
| **Windows (64-bit)** | `velflow-vlc-windows-x64.zip` | Close VLC, double-click `install.bat` | Double-click `uninstall.bat` | Drag any video onto `play.bat` |
| **macOS (Apple Silicon)** | `velflow-vlc-macos-arm64.tar.gz` | Double-click `install.command` | Double-click `uninstall.command` | `./play.sh video.mkv` |
| **macOS (Intel)** | `velflow-vlc-macos-x64.tar.gz` | Double-click `install.command` | Double-click `uninstall.command` | `./play.sh video.mkv` |
| **Linux (64-bit)** | `velflow-vlc-linux-x64.tar.gz` | Run `./install.sh` | Run `./uninstall.sh` | `./play.sh video.mkv` |

After running the installer once:
- **Just open any video in VLC normally** — VelFlow runs automatically!
- On Windows, `install.bat` also registers the **`velflow://`** bridge automatically so the YouTube extension's **"Open in VLC"** button works right away.

### Adjust Settings Inside VLC
- **Windows / Linux:** **Tools → Preferences → Show settings: All → Video → Filters → VelFlow**
- **macOS:** **VLC → Settings → Show All → Video → Filters → VelFlow**
- For **4K (`2160p`)** motion smoothing on strong GPUs, set **Largest video height to smooth** to `2160`.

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

Want to compile the VLC plugin from source or modify the YouTube extension? See [BUILDING.md](BUILDING.md).

## Licence

[LGPL-2.1-or-later](LICENSE) — independent project, not affiliated with or endorsed by VideoLAN or YouTube.
