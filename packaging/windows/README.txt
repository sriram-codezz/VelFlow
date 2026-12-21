Smooth Motion & HDR for VLC 3.0.x (Windows 64-bit)
==================================================

Requirements:
- VLC Media Player 3.0.x (64-bit) from https://www.videolan.org/vlc/
- A GPU with Vulkan drivers (most NVIDIA, AMD, and Intel GPUs)

Option 1 — One-Click Install (Recommended):
  1. Close VLC if it is open.
  2. Double-click install.bat (accept the Administrator prompt).
  3. Open any video in VLC normally!
  To remove later, close VLC and double-click uninstall.bat.

Option 2 — Portable (No Install):
  Drag and drop any video file onto play.bat, or run:
    play.bat [--anime] [--look] [--debug] "path\to\video.mkv"

Settings inside VLC:
  Tools -> Preferences -> Show settings: All -> Video -> Filters -> Smooth
  - For 4K (2160p) motion smoothing on strong GPUs, set
    "Largest video height to smooth" to 2160.
