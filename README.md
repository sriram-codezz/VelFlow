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

## YouTube Extension — Instant Setup

Enhance every YouTube video live in your browser (Chrome, Edge, Brave, Opera, or Firefox) with **zero coding**:

### Fastest Way — True 1-Click Install (Userscript)
If you use **Tampermonkey** or **Violentmonkey** in any browser, click once to install (auto-updates from GitHub):
- 👉 **[Install VelFlow YouTube Userscript (1-Click)](https://raw.githubusercontent.com/sriram-codezz/VelFlow/main/yt-extension/velflow-youtube.user.js)**
- Click the **Vel icon** on YouTube to toggle ON/OFF (`Alt + V` for Before/After) · **Right-click** the Vel icon to cycle presets (`HDR Glow` → `Anime Pop` → `Cinema` → `Vivid`) · Click the **VLC icon** to open in VLC at 60–120 fps!

### Full Extension (With Sliders & Toolbar Popup) — 1-Click Setup Helper
1. Download **`velflow-yt-extension.zip`** from **[Releases](../../releases/latest)** and extract it.
2. Run the setup helper inside the extracted folder:
   - **Windows:** Double-click **`1-Click-Setup.bat`** — it copies VelFlow to a safe permanent folder, copies the path to your clipboard, and opens your browser's Extensions page automatically! Then just turn ON **Developer mode**, click **Load unpacked**, press **`Ctrl+V`**, and hit **Enter**.
   - **macOS:** Double-click **`1-Click-Setup.command`** (copies to `Application Support` + clipboard).
   - **Linux:** Run **`./1-click-setup.sh`** (copies to `~/.local/share/velflow` + clipboard).

<details>
<summary>Manual browser steps (Chrome / Brave / Opera / Edge / Firefox)</summary>

- **Chrome / Brave / Opera:** Open `chrome://extensions` (`brave://extensions` / `opera://extensions`) → turn ON **Developer mode** (top-right) → **Load unpacked** → pick the `extension` folder (contains `manifest.json`).
- **Microsoft Edge:** Open `edge://extensions` → turn ON **Developer mode** (left sidebar) → **Load unpacked** → pick the `extension` folder.
- **Firefox (109+):** Open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on...** → pick `extension/manifest.json`.

</details>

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
- **In-app Control Panel (recommended):**
  - **Windows / Linux:** **View → VelFlow**
  - **macOS:** **VLC → Extensions → VelFlow**
  - Shows live detected GPU/backend status, quick ON/OFF toggle, presets (**Smooth Film**, **Anime Clean**, **HDR Glow**, **Reset**), motion/FPS/backend/RCAS controls, and HDR sliders.
  - *(Note: VLC 3.0.x does not allow external video filter plugins to add buttons to the bottom playbar without patching VLC itself, so VelFlow uses VLC's native menu entry.)*
- **Full Advanced Preferences:**
  - **Windows / Linux:** **Tools → Preferences → Show settings: All → Video → Filters → VelFlow**
  - **macOS:** **VLC → Settings → Show All → Video → Filters → VelFlow**
- For **4K (`2160p`)** motion smoothing on strong GPUs, set **Largest video height to smooth** to `2160`.

---

## Portable CLI Options (VLC)

When using `play.bat` (Windows) or `./play.sh` (Linux/macOS):

| Option | Default | Meaning |
|---|---|---|
| `--smooth-motion` | `motion` | `motion`, `anime`, or `off` |
| `--smooth-fps` | `0` | Target frame rate, up to 240 (`0` matches your screen) |
| `--smooth-backend` | `auto` | `auto`, `vendor`, `nvfruc` (optional user-supplied NVIDIA NvOFFRUC, 8-bit SDR only), or `velflow` |
| `--smooth-nvfruc-dir` | *(empty)* | Optional folder containing `libNvOFFRUC.so` / `NvOFFRUC.dll` and CUDA 11 runtime |
| `--smooth-strength` | `1.0` | Optical-flow interpolation strength (`0.0` to `1.0`) |
| `--smooth-upscale` | `auto` | `auto` (RCAS 0.22), `rcas` (0.35), or `off` |
| `--smooth-sharpness` | `0.0` | Adaptive sharpening override (`0.0` uses the mode default, up to `1.0`) |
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
