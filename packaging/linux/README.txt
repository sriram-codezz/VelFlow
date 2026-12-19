Smooth Motion & HDR for VLC 3.0.x (Linux)
=========================================

Requirements:
- VLC Media Player 3.0.x (e.g. sudo apt install vlc)
- A GPU with Vulkan drivers (most NVIDIA, AMD, and Intel GPUs)

Option 1 — One-Step Install (Recommended):
  chmod +x install.sh uninstall.sh play.sh
  ./install.sh
  After installation, just open any video in VLC normally!
  To remove later, run: ./uninstall.sh

Option 2 — Portable (No Install):
  ./play.sh /path/to/video.mkv
  ./play.sh --anime cartoon.mp4    # skips repeated drawings
  ./play.sh --look video.mkv       # more contrast and colour for non-HDR videos
  ./play.sh --debug video.mkv      # shows what the plugin is doing

Settings inside VLC:
  Tools -> Preferences -> Show settings: All -> Video -> Filters -> Smooth
  - For 4K (2160p) motion smoothing on strong GPUs, set
    "Largest video height to smooth" to 2160.
