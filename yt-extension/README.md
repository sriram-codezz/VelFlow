# VelFlow — All-Web Optical Flow & HDR Extension

Real-time **WebGL2 Optical Flow frame interpolation (60–144+ fps)**, **HDR Glow**, **Anime Pop**, **Cinema**, and **Vel Sharpness** on **every website with HTML5 `<video>`** (on by default, with a per-site pause toggle) — plus a 1-click **Open in VLC** button.

## Install in 30 Seconds (No Coding)

### Chrome / Edge / Brave / Opera
1. Download and extract `velflow-yt-extension.zip` from the Releases page.
2. Open `chrome://extensions` (or `edge://extensions` / `brave://extensions`).
3. Turn on **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the extracted `extension` folder (contains `manifest.json`).

### Firefox (109+)
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on...** and select `manifest.json` from the extracted folder.

## Usage
- **YouTube:** VelFlow adds three inline controls to the YouTube player bar:
  - **Vel toggle button** — enable/disable instantly (`Alt + V` for Before/After; right-click for HDR Filters).
  - **FPS pill button (`AUTO` / `60` / `90` / `120` / `144`)** — click to open the unified **Optical Flow + HDR Filters** panel (`Alt + F`), or right-click to quick-cycle target FPS.
  - **VLC launch button** — optionally hand off the video at your current timestamp to VLC.
- **All Other Video Sites (Twitch, Vimeo, Reddit, X, course players, local HTML5 video, embedded iframes):**
  - VelFlow automatically hooks the active/largest visible `<video>` and shows a compact, auto-hiding floating corner pill (**Vel / FPS / VLC**) — non-video pages stay completely untouched.
  - Pause or resume any individual domain anytime from the panel footer or the toolbar popup (**Active on site** / **Paused on site**).
- **Compatibility notes:**
  - Cross-origin videos without CORS headers automatically fall back to compositor-level SVG HDR/color/sharpening (`shader.js`).
  - DRM-protected streams (Netflix, Prime Video, Disney+, etc.) block WebGL frame reads at the browser level.
- Click the **VelFlow** toolbar icon to switch presets (`HDR Glow`, `Anime Pop`, `Cinema`, `Vivid`), adjust optical flow & picture sliders, pause the current domain, or launch in VLC.
