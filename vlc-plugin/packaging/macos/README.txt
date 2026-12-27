VelFlow for VLC 3.0.x (macOS)
=========================================

Requirements:
- VLC Media Player 3.0.x installed in /Applications/VLC.app
  (https://www.videolan.org/vlc/)
- Vulkan / MoltenVK runtime:
    brew install molten-vk vulkan-loader
  (or install the LunarG Vulkan SDK from https://vulkan.lunarg.com/)

Option 1 — One-Click Install (Recommended):
  1. Close VLC if it is open.
  2. Double-click install.command.
     - First-run Gatekeeper note: macOS may warn about downloaded scripts.
       Right-click install.command -> Open -> Open (or run "sh install.command"
       in Terminal).
     - Bundle signature note: installing into /Applications/VLC.app modifies
       the signed VLC.app bundle. If your Mac's security policy blocks modified
       apps, use Option 2 (./play.sh) instead, which leaves VLC.app untouched.
  3. Open any video in VLC normally!
  To remove later, close VLC and double-click uninstall.command.

Option 2 — Portable (No Install, Leaves VLC.app Untouched):
  ./play.sh /path/to/video.mkv
  ./play.sh --anime cartoon.mp4    # skips repeated drawings
  ./play.sh --look video.mkv       # more contrast and colour for non-HDR videos
  ./play.sh --debug video.mkv      # shows what the plugin is doing

Settings inside VLC:
  Control panel: VLC -> Extensions -> VelFlow
  Advanced: VLC -> Settings (Preferences) -> Show All -> Video -> Filters -> VelFlow
  - For 4K (2160p) motion smoothing on Apple Silicon / strong GPUs, set
    "Largest video height to smooth" to 2160.
