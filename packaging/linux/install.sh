#!/bin/sh
# Installs Smooth Motion & HDR plugin for VLC 3.0.x on Linux.
set -eu

HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
PLUGIN_SRC="$HERE/libsmooth_plugin.so"

if [ ! -f "$PLUGIN_SRC" ]; then
    echo "[ERROR] libsmooth_plugin.so not found next to install.sh." >&2
    exit 1
fi

# Detect VLC 3.0.x system plugins directory
PLUGINS_DIR=""
if command -v pkg-config >/dev/null 2>&1; then
    pc_dir=$(pkg-config --variable=pluginsdir vlc-plugin 2>/dev/null || true)
    if [ -n "$pc_dir" ] && [ -d "$pc_dir" ]; then
        PLUGINS_DIR="$pc_dir"
    fi
fi

if [ -z "$PLUGINS_DIR" ]; then
    for candidate in \
        /usr/lib/x86_64-linux-gnu/vlc/plugins \
        /usr/lib64/vlc/plugins \
        /usr/lib/vlc/plugins \
        /usr/lib/aarch64-linux-gnu/vlc/plugins
    do
        if [ -d "$candidate" ]; then
            PLUGINS_DIR="$candidate"
            break
        fi
    done
fi

if [ -z "$PLUGINS_DIR" ]; then
    echo "[ERROR] VLC 3.0.x plugins directory was not found." >&2
    echo "Please install VLC 3.0.x (e.g. 'sudo apt install vlc') and run install.sh again." >&2
    exit 1
fi

TARGET_DIR="$PLUGINS_DIR/video_filter"
TARGET_FILE="$TARGET_DIR/libsmooth_plugin.so"

# Decide whether sudo is needed for installing into the system plugins dir
SUDO=""
if [ "$(id -u)" -ne 0 ]; then
    if [ -d "$TARGET_DIR" ]; then
        if [ ! -w "$TARGET_DIR" ]; then
            SUDO="sudo"
        fi
    elif [ ! -w "$PLUGINS_DIR" ]; then
        SUDO="sudo"
    fi
fi

if [ -n "$SUDO" ] && ! command -v sudo >/dev/null 2>&1; then
    echo "[ERROR] Root permission is required to write to $TARGET_DIR, but 'sudo' is not available." >&2
    echo "Re-run this script as root." >&2
    exit 1
fi

echo "Installing Smooth Motion & HDR plugin into:"
echo "  $TARGET_DIR/"
echo ""

$SUDO mkdir -p "$TARGET_DIR"
$SUDO cp "$PLUGIN_SRC" "$TARGET_FILE"
$SUDO chmod 644 "$TARGET_FILE"

# Refresh VLC plugin cache if vlc-cache-gen is available
CACHE_GEN=""
if command -v vlc-cache-gen >/dev/null 2>&1; then
    CACHE_GEN=$(command -v vlc-cache-gen)
else
    VLC_LIB_DIR=$(dirname -- "$PLUGINS_DIR")
    for candidate in \
        "$VLC_LIB_DIR/vlc-cache-gen" \
        /usr/lib/x86_64-linux-gnu/vlc/vlc-cache-gen \
        /usr/lib64/vlc/vlc-cache-gen \
        /usr/lib/vlc/vlc-cache-gen \
        /usr/lib/aarch64-linux-gnu/vlc/vlc-cache-gen
    do
        if [ -x "$candidate" ]; then
            CACHE_GEN="$candidate"
            break
        fi
    done
fi

if [ -n "$CACHE_GEN" ]; then
    echo "Updating VLC plugin cache..."
    $SUDO "$CACHE_GEN" "$PLUGINS_DIR" >/dev/null 2>&1 || true
fi

# Enable the filter automatically in the user's VLC config (vlcrc)
VLC_CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/vlc"
VLCRC="$VLC_CONFIG_DIR/vlcrc"
mkdir -p "$VLC_CONFIG_DIR"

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

echo ""
echo "[DONE] Smooth Motion & HDR is installed and enabled!"
echo "Just open any video in VLC normally."
echo "To customize settings in VLC: Tools -> Preferences -> Show settings: All -> Video -> Filters -> Smooth"
