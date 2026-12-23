# VelFlow — YouTube Extension

Real-time **WebGL2 Optical Flow frame interpolation (60–144+ fps)**, **HDR Glow**, **Anime Pop**, **Cinema**, and **Vel Sharpness** directly inside YouTube — plus a 1-click **Open in VLC** button that hands off the current video (at your exact timestamp) to the VelFlow VLC plugin for full **60–120 fps Vulkan motion interpolation**.

## Install in 30 Seconds (No Coding)

### Chrome / Edge / Brave / Opera
1. Download and extract `velflow-yt-extension.zip` from the Releases page.
2. Open `chrome://extensions` (or `edge://extensions` / `brave://extensions`).
3. Turn on **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the extracted `velflow-yt-extension` folder.

### Firefox (109+)
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on...** and select `manifest.json` from the extracted folder.

## Usage
- Open any YouTube video: VelFlow adds three controls directly to the YouTube player bar:
  - **Vel toggle button** — enable/disable VelFlow HDR Glow + Optical Flow instantly (`Alt + V` for Before/After).
  - **Frame Adjustment button (`AUTO` / `60` / `90` / `120` / `144`)** — click to open the floating **Optical Flow · Frame Adjust** panel (`Alt + F`), or right-click to quick-cycle target frame rate.
  - **VLC launch button** — optionally hand off the video at your current timestamp to VLC.
- Inside **Frame Adjust**, switch Optical Flow modes (`Off`, `Film`, `Anime`, `Ultra`), pick Target FPS (`Auto`, `60`, `90`, `120`, `144`), dial **Flow Smoothness**, toggle **Crisp Motion (Catmull-Rom)**, or enable **Split Compare**.
- Click the **VelFlow** toolbar icon to switch HDR presets (`HDR Glow`, `Anime Pop`, `Cinema`, `Vivid`), adjust optical flow & picture sliders, or launch in VLC.
