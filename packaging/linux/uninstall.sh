#!/bin/sh
# Uninstalls Smooth Motion & HDR plugin for VLC 3.0.x on Linux.
set -eu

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

if [ -n "$PLUGINS_DIR" ]; then
    TARGET_DIR="$PLUGINS_DIR/video_filter"
    TARGET_FILE="$TARGET_DIR/libsmooth_plugin.so"

    SUDO=""
    if [ "$(id -u)" -ne 0 ] && [ -d "$TARGET_DIR" ] && [ ! -w "$TARGET_DIR" ]; then
        SUDO="sudo"
    elif [ "$(id -u)" -ne 0 ] && [ ! -w "$PLUGINS_DIR" ]; then
        SUDO="sudo"
    fi

    if [ -n "$SUDO" ] && ! command -v sudo >/dev/null 2>&1; then
        echo "[ERROR] Root permission is required to modify $PLUGINS_DIR, but 'sudo' is not available." >&2
        echo "Re-run this script as root." >&2
        exit 1
    fi

    if [ -f "$TARGET_FILE" ]; then
        $SUDO rm -f "$TARGET_FILE"
        echo "Removed $TARGET_FILE"
    else
        echo "Plugin was not installed in $TARGET_DIR."
    fi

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
else
    echo "VLC plugins directory not found; skipping plugin removal."
fi

# Remove postproc from user's vlcrc
VLC_CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/vlc"
VLCRC="$VLC_CONFIG_DIR/vlcrc"
if [ -f "$VLCRC" ]; then
    TMP_RC="$VLCRC.tmp.$$"
    awk '
    /^[ \t]*video-filter[ \t]*=/ {
        line = $0
        sub(/\r$/, "", line)
        sub(/^[^=]*=/, "", line)
        gsub(/^[ \t]+|[ \t]+$/, "", line)
        n = split(line, parts, ":")
        out = ""
        for (i = 1; i <= n; i++) {
            if (parts[i] != "" && parts[i] != "postproc") {
                out = (out == "" ? parts[i] : out ":" parts[i])
            }
        }
        if (out != "") {
            print "video-filter=" out
        } else {
            print "#video-filter="
        }
        next
    }
    { print }
    ' "$VLCRC" > "$TMP_RC"
    mv "$TMP_RC" "$VLCRC"
    echo "Updated $VLCRC."
fi

echo ""
echo "[DONE] Smooth Motion & HDR has been uninstalled."
