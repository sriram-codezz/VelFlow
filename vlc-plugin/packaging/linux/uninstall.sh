#!/bin/sh
# Uninstalls VelFlow plugin for VLC 3.0.x on Linux.
set -eu

# Resolve invoking user's home directory (handle sudo cleanly)
TARGET_USER=""
TARGET_GROUP=""
TARGET_HOME="${HOME:-}"
if [ "$(id -u)" -eq 0 ] && [ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != "root" ]; then
    TARGET_USER="$SUDO_USER"
    TARGET_GROUP=$(id -gn "$TARGET_USER" 2>/dev/null || true)
    if command -v getent >/dev/null 2>&1; then
        passwd_home=$(getent passwd "$TARGET_USER" 2>/dev/null | cut -d: -f6 || true)
        if [ -n "$passwd_home" ]; then
            TARGET_HOME="$passwd_home"
        fi
    fi
    if [ -z "$TARGET_HOME" ] || [ "$TARGET_HOME" = "${HOME:-}" ]; then
        eval_home=$(eval "printf '%s' ~$TARGET_USER" 2>/dev/null || true)
        if [ -n "$eval_home" ] && [ "$eval_home" != "~$TARGET_USER" ]; then
            TARGET_HOME="$eval_home"
        fi
    fi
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

if [ -n "$PLUGINS_DIR" ]; then
    TARGET_DIR="$PLUGINS_DIR/video_filter"
    TARGET_FILE="$TARGET_DIR/libvelflow_plugin.so"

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
        if [ -f "$TARGET_FILE" ]; then
            echo "[ERROR] Failed to remove $TARGET_FILE. Close VLC first and try again." >&2
            exit 1
        fi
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
    if [ -d /snap/vlc ] || (command -v snap >/dev/null 2>&1 && snap list vlc >/dev/null 2>&1) \
       || [ -d /var/lib/flatpak/app/org.videolan.VLC ] \
       || [ -d "$TARGET_HOME/.local/share/flatpak/app/org.videolan.VLC" ] \
       || (command -v flatpak >/dev/null 2>&1 && flatpak list --app 2>/dev/null | grep -q 'org\.videolan\.VLC'); then
        echo "Detected Snap/Flatpak VLC (read-only sandbox); skipping system plugin removal."
    else
        echo "Native VLC plugins directory not found; skipping plugin removal."
    fi
fi

# Remove postproc and smooth from the invoking user's vlcrc
if [ -n "$TARGET_USER" ]; then
    CONFIG_BASE="$TARGET_HOME/.config"
else
    CONFIG_BASE="${XDG_CONFIG_HOME:-$TARGET_HOME/.config}"
fi
VLCRC="$CONFIG_BASE/vlc/vlcrc"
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
if [ -n "$TARGET_USER" ]; then
    DATA_BASE="$TARGET_HOME/.local/share"
else
    DATA_BASE="${XDG_DATA_HOME:-$TARGET_HOME/.local/share}"
fi
EXT_FILE="$DATA_BASE/vlc/lua/extensions/velflow.lua"
if [ -f "$EXT_FILE" ]; then
    rm -f "$EXT_FILE"
    echo "Removed $EXT_FILE"
fi

echo ""
echo "[DONE] VelFlow has been uninstalled."
