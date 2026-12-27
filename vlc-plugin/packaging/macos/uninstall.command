#!/bin/sh
# Uninstalls VelFlow plugin for VLC 3.0.x on macOS.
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

VLC_APP="/Applications/VLC.app"
PLUGINS_DIR="$VLC_APP/Contents/MacOS/plugins"
TARGET_FILE="$PLUGINS_DIR/libvelflow_plugin.dylib"

if [ -d "$PLUGINS_DIR" ]; then
    SUDO=""
    if [ "$(id -u)" -ne 0 ] && [ ! -w "$PLUGINS_DIR" ]; then
        SUDO="sudo"
    fi

    if [ -f "$TARGET_FILE" ]; then
        $SUDO rm -f "$TARGET_FILE"
        if [ -f "$TARGET_FILE" ]; then
            echo "[ERROR] Failed to remove $TARGET_FILE. Close VLC first and try again." >&2
            pause_if_tty
            exit 1
        fi
        echo "Removed $TARGET_FILE"
    else
        echo "Plugin was not installed in $PLUGINS_DIR."
    fi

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
else
    echo "VLC was not found at $VLC_APP; skipping plugin removal."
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

# Remove postproc and smooth from the invoking user's vlcrc
VLCRC="$TARGET_HOME/Library/Preferences/org.videolan.vlc/vlcrc"
if [ -f "$VLCRC" ]; then
    TMP_RC="$VLCRC.tmp.$$"
    awk '
    /^[ \t]*video-filter[ \t]*=/ {
        line = $0
        sub(/\r$/, "", line)
        sub(/^[^=]*=/, "", line)
        n = split(line, parts, ":")
        out = ""
        for (i = 1; i <= n; i++) {
            gsub(/^[ \t]+|[ \t]+$/, "", parts[i])
            if (parts[i] != "" && parts[i] != "postproc" && parts[i] != "smooth") {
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
    if [ -n "$TARGET_USER" ]; then
        chown "${TARGET_USER}${TARGET_GROUP:+:$TARGET_GROUP}" "$VLCRC" 2>/dev/null || true
    fi
    echo "Updated $VLCRC."
fi

# Remove the in-app VLC Lua extension if installed
EXT_FILE="$TARGET_HOME/Library/Application Support/org.videolan.vlc/lua/extensions/velflow.lua"
if [ -f "$EXT_FILE" ]; then
    rm -f "$EXT_FILE"
    echo "Removed $EXT_FILE"
fi

echo ""
echo "[DONE] VelFlow has been uninstalled."
pause_if_tty
