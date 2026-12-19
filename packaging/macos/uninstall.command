#!/bin/sh
# Uninstalls Smooth Motion & HDR plugin for VLC 3.0.x on macOS.
# Double-click this file in Finder or run it in Terminal.
set -eu

pause_if_tty() {
    if [ -t 0 ]; then
        printf '\nPress Enter to close...'
        read -r _ || true
    fi
}

VLC_APP="/Applications/VLC.app"
PLUGINS_DIR="$VLC_APP/Contents/MacOS/plugins"
TARGET_FILE="$PLUGINS_DIR/libsmooth_plugin.dylib"

if [ -d "$PLUGINS_DIR" ]; then
    SUDO=""
    if [ "$(id -u)" -ne 0 ] && [ ! -w "$PLUGINS_DIR" ]; then
        SUDO="sudo"
    fi

    if [ -f "$TARGET_FILE" ]; then
        $SUDO rm -f "$TARGET_FILE"
        echo "Removed $TARGET_FILE"
    else
        echo "Plugin was not installed in $PLUGINS_DIR."
    fi

    CACHE_GEN="$VLC_APP/Contents/MacOS/vlc-cache-gen"
    if [ -x "$CACHE_GEN" ]; then
        echo "Updating VLC plugin cache..."
        $SUDO "$CACHE_GEN" "$PLUGINS_DIR" >/dev/null 2>&1 || true
    fi
else
    echo "VLC was not found at $VLC_APP; skipping plugin removal."
fi

# Remove postproc from user's vlcrc
VLCRC="$HOME/Library/Preferences/org.videolan.vlc/vlcrc"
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
pause_if_tty
