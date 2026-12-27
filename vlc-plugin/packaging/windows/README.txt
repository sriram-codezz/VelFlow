VelFlow for VLC 3.0.x (Windows 64-bit)
======================================

Requirements:
- VLC Media Player 3.0.x (64-bit) from https://www.videolan.org/vlc/
- A GPU with Vulkan drivers (NVIDIA, AMD, or Intel)

Option 1 — One-Click Install (Recommended):
  1. Close VLC if it is open.
  2. Double-click install.bat (approve the admin prompt).
  3. Open any video in VLC normally — VelFlow runs automatically!
     This also registers the velflow:// bridge for the VelFlow YouTube extension.
  To remove later, close VLC and double-click uninstall.bat.

Option 2 — Portable (No Install):
  Drag and drop any video file onto play.bat.

Settings inside VLC:
  Control panel: View -> VelFlow
  Advanced: Tools -> Preferences -> Show settings: All -> Video -> Filters -> VelFlow
  - For 4K (2160p) motion smoothing on strong GPUs, set
    "Largest video height to smooth" to 2160.
