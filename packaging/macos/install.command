#!/bin/sh
# Installs Smooth Motion & HDR plugin for VLC 3.0.x on macOS.
# Double-click this file in Finder or run it in Terminal.
set -eu

pause_if_tty() {
    if [ -t 0 ]; then
        printf '\nPress Enter to close...'
        read -r _ || true
    fi
}

HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
PLUGIN_SRC="$HERE/libsmooth_plugin.dylib"
VLC_APP="/Applications/VLC.app"
PLUGINS_DIR="$VLC_APP/Contents/MacOS/plugins"
TARGET_FILE="$PLUGINS_DIR/libsmooth_plugin.dylib"

if [ ! -f "$PLUGIN_SRC" ]; then
    echo "[ERROR] libsmooth_plugin.dylib not found next to install.command." >&2
    pause_if_tty
    exit 1
fi

if [ ! -d "$PLUGINS_DIR" ]; then
    echo "[ERROR] VLC Media Player was not found at $VLC_APP." >&2
    echo "Please install VLC 3.0.x from https://www.videolan.org/vlc/ into /Applications and run install.command again." >&2
    pause_if_tty
    exit 1
fi

SUDO=""
if [ "$(id -u)" -ne 0 ] && [ ! -w "$PLUGINS_DIR" ]; then
    SUDO="sudo"
fi

echo "Installing Smooth Motion & HDR plugin into:"
echo "  $PLUGINS_DIR/"
echo ""

$SUDO cp "$PLUGIN_SRC" "$TARGET_FILE"
$SUDO chmod 644 "$TARGET_FILE"

# Clear macOS Gatekeeper quarantine attribute if present
if command -v xattr >/dev/null 2>&1; then
    $SUDO xattr -d com.apple.quarantine "$TARGET_FILE" 2>/dev/null || true
fi

# Refresh VLC plugin cache if vlc-cache-gen is bundled
CACHE_GEN="$VLC_APP/Contents/MacOS/vlc-cache-gen"
if [ -x "$CACHE_GEN" ]; then
    echo "Updating VLC plugin cache..."
    $SUDO "$CACHE_GEN" "$PLUGINS_DIR" >/dev/null 2>&1 || true
fi

# Enable the filter automatically in the user's VLC config (vlcrc)
VLC_PREFS_DIR="$HOME/Library/Preferences/org.videolan.vlc"
VLCRC="$VLC_PREFS_DIR/vlcrc"
mkdir -p "$VLC_PREFS_DIR"

echo "Enabling Smooth Motion & HDR in $VLCRC..."
TMP_RC="$VLCRC.tmp.$$"
if [ -f "$VLCRC" ]; then
    awk '
    BEGIN { found = 0 }
    !found && /^[ \t]*#?[ \t]*video-filter[ \t]*=/ {
        found = 1
        line = $0
        sub(/\r$/, "", line)
        sub(/^[^=]*=/, "", line)
        gsub(/^[ \t]+|[ \t]+$/, "", line)
        if (line == "") {
            print "video-filter=postproc"
        } else {
            n = split(line, parts, ":")
            has = 0
            for (i = 1; i <= n; i++) {
                if (parts[i] == "postproc") {
                    has = 1
                    break
                }
            }
            if (has) {
                print "video-filter=" line
            } else {
                print "video-filter=" line ":postproc"
            }
        }
        next
    }
    { print }
    END {
        if (!found) {
            print "video-filter=postproc"
        }
    }
    ' "$VLCRC" > "$TMP_RC"
else
    printf 'video-filter=postproc\n' > "$TMP_RC"
fi
mv "$TMP_RC" "$VLCRC"

# Check for Vulkan / MoltenVK runtime
HAS_VULKAN=0
for lib in \
    /opt/homebrew/lib/libMoltenVK.dylib \
    /usr/local/lib/libMoltenVK.dylib \
    /opt/homebrew/lib/libvulkan.1.dylib \
    /usr/local/lib/libvulkan.1.dylib \
    /opt/homebrew/share/vulkan/icd.d/MoltenVK_icd.json \
    /usr/local/share/vulkan/icd.d/MoltenVK_icd.json \
    "${VULKAN_SDK:-}/lib/libMoltenVK.dylib" \
    "${VULKAN_SDK:-}/lib/libvulkan.1.dylib"
do
    if [ -f "$lib" ]; then
        HAS_VULKAN=1
        break
    fi
done

echo ""
echo "[DONE] Smooth Motion & HDR is installed and enabled!"
echo "Just open any video in VLC normally."
echo "To customize settings in VLC: VLC -> Settings -> Show All -> Video -> Filters -> Smooth"

if [ "$HAS_VULKAN" -eq 0 ]; then
    echo ""
    echo "[NOTE] Vulkan / MoltenVK was not detected on this Mac."
    echo "Without Vulkan/MoltenVK, videos will play normally without smoothing or HDR conversion."
    echo "To install via Homebrew:  brew install molten-vk vulkan-loader"
    echo "Or install the LunarG Vulkan SDK from https://vulkan.lunarg.com/"
fi

pause_if_tty
