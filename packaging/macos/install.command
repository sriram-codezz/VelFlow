#!/bin/sh
# Installs Smooth Motion & HDR plugin for VLC 3.0.x on macOS.
# Double-click this file in Finder or run it in Terminal.
set -eu

NO_PAUSE=0
if [ "${SMOOTH_NO_PAUSE:-0}" = "1" ]; then
    NO_PAUSE=1
fi
for arg in "$@"; do
    case "$arg" in
        --no-pause) NO_PAUSE=1 ;;
    esac
done

pause_if_tty() {
    if [ "$NO_PAUSE" -eq 0 ] && [ -t 0 ]; then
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
CACHE_GEN=""
for candidate in \
    "$VLC_APP/Contents/MacOS/vlc-cache-gen" \
    "$VLC_APP/Contents/MacOS/bin/vlc-cache-gen"
do
    if [ -x "$candidate" ]; then
        CACHE_GEN="$candidate"
        break
    fi
done

if [ -n "$CACHE_GEN" ]; then
    echo "Updating VLC plugin cache..."
    $SUDO "$CACHE_GEN" "$PLUGINS_DIR" >/dev/null 2>&1 || true
fi

# Resolve invoking user's home directory (handle sudo cleanly)
TARGET_USER=""
TARGET_GROUP=""
TARGET_HOME="${HOME:-}"
if [ "$(id -u)" -eq 0 ] && [ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != "root" ]; then
    TARGET_USER="$SUDO_USER"
    TARGET_GROUP=$(id -gn "$TARGET_USER" 2>/dev/null || true)
    if command -v dscl >/dev/null 2>&1; then
        dscl_home=$(dscl . -read "/Users/$TARGET_USER" NFSHomeDirectory 2>/dev/null | awk '/^NFSHomeDirectory:/ { sub(/^NFSHomeDirectory:[ \t]*/, ""); print; exit }' || true)
        if [ -n "$dscl_home" ]; then
            TARGET_HOME="$dscl_home"
        fi
    fi
    if [ -z "$TARGET_HOME" ] || [ "$TARGET_HOME" = "${HOME:-}" ]; then
        eval_home=$(eval "printf '%s' ~$TARGET_USER" 2>/dev/null || true)
        if [ -n "$eval_home" ] && [ "$eval_home" != "~$TARGET_USER" ]; then
            TARGET_HOME="$eval_home"
        fi
    fi
fi

ensure_dir() {
    if [ ! -d "$1" ]; then
        mkdir -p "$1"
        if [ -n "$TARGET_USER" ]; then
            chown "${TARGET_USER}${TARGET_GROUP:+:$TARGET_GROUP}" "$1" 2>/dev/null || true
        fi
    fi
}

# Enable the filter automatically in the invoking user's VLC config (vlcrc)
VLC_PREFS_DIR="$TARGET_HOME/Library/Preferences/org.videolan.vlc"
VLCRC="$VLC_PREFS_DIR/vlcrc"
ensure_dir "$TARGET_HOME/Library"
ensure_dir "$TARGET_HOME/Library/Preferences"
ensure_dir "$VLC_PREFS_DIR"

echo "Enabling Smooth Motion & HDR in $VLCRC..."
TMP_RC="$VLCRC.tmp.$$"
if [ -f "$VLCRC" ]; then
    awk '
    {
        lines[NR] = $0
        if ($0 ~ /^[ \t]*video-filter[ \t]*=/) {
            has_active = 1
        } else if ($0 ~ /^[ \t]*#[ \t]*video-filter[ \t]*=/) {
            last_comment = NR
        }
    }
    END {
        for (idx = 1; idx <= NR; idx++) {
            line = lines[idx]
            if ((has_active && line ~ /^[ \t]*video-filter[ \t]*=/) || (!has_active && idx == last_comment)) {
                sub(/\r$/, "", line)
                sub(/^[^=]*=/, "", line)
                n = split(line, parts, ":")
                out = ""
                has = 0
                for (i = 1; i <= n; i++) {
                    gsub(/^[ \t]+|[ \t]+$/, "", parts[i])
                    if (parts[i] != "") {
                        if (parts[i] == "postproc") has = 1
                        out = (out == "" ? parts[i] : out ":" parts[i])
                    }
                }
                if (!has) {
                    out = (out == "" ? "postproc" : out ":postproc")
                }
                print "video-filter=" out
            } else {
                print line
            }
        }
        if (!has_active && last_comment == 0) {
            print "video-filter=postproc"
        }
    }
    ' "$VLCRC" > "$TMP_RC"
else
    printf 'video-filter=postproc\n' > "$TMP_RC"
fi
mv "$TMP_RC" "$VLCRC"
if [ -n "$TARGET_USER" ]; then
    chown "${TARGET_USER}${TARGET_GROUP:+:$TARGET_GROUP}" "$VLCRC" 2>/dev/null || true
fi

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
