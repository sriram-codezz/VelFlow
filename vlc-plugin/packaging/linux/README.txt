VelFlow for VLC 3.0.x (Linux 64-bit)
================================================

Requirements:
- Native VLC Media Player 3.0.x (e.g. sudo apt install vlc)
  (Note: Snap and Flatpak VLC run in read-only sandboxes; use a native
   distro VLC package for system install, or use Option 2 ./play.sh.)
- A GPU with Vulkan drivers (most NVIDIA, AMD, and Intel GPUs)

Option 1 — One-Step Install (Recommended):
  1. Close VLC if it is open.
  2. Run:
       chmod +x install.sh uninstall.sh play.sh
       ./install.sh
  3. Open any video in VLC normally!
  To remove later, close VLC and run: ./uninstall.sh

Option 2 — Portable (No Install):
  ./play.sh /path/to/video.mkv
  ./play.sh --anime cartoon.mp4    # skips repeated drawings
  ./play.sh --look video.mkv       # more contrast and colour for non-HDR videos
  ./play.sh --debug video.mkv      # shows what the plugin is doing

Settings inside VLC:
  Control panel: View -> VelFlow
  Advanced: Tools -> Preferences -> Show settings: All -> Video -> Filters -> VelFlow
  - For 4K (2160p) motion smoothing on strong GPUs, set
    "Largest video height to smooth" to 2160.
