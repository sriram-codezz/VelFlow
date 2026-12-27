#!/bin/sh
# Installs VelFlow plugin for VLC 3.0.x on Linux.
set -eu

HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
PLUGIN_SRC="$HERE/libvelflow_plugin.so"

if [ ! -f "$PLUGIN_SRC" ]; then
    echo "[ERROR] libvelflow_plugin.so not found next to install.sh." >&2
    exit 1
fi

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

if [ -z "$PLUGINS_DIR" ]; then
    HAS_SNAP=0
    HAS_FLATPAK=0
    if [ -d /snap/vlc ] || (command -v snap >/dev/null 2>&1 && snap list vlc >/dev/null 2>&1); then
        HAS_SNAP=1
    fi
    if [ -d /var/lib/flatpak/app/org.videolan.VLC ] \
       || [ -d "$TARGET_HOME/.local/share/flatpak/app/org.videolan.VLC" ] \
       || (command -v flatpak >/dev/null 2>&1 && flatpak list --app 2>/dev/null | grep -q 'org\.videolan\.VLC'); then
        HAS_FLATPAK=1
    fi

    echo "[ERROR] Native VLC 3.0.x plugins directory was not found." >&2
    if [ "$HAS_SNAP" -eq 1 ] || [ "$HAS_FLATPAK" -eq 1 ]; then
        echo "Detected Snap and/or Flatpak VLC, which runs in a read-only sandbox that" >&2
        echo "prevents installing plugins into VLC's system plugin directory." >&2
        echo "Either install your distro's native VLC package (e.g. 'sudo apt install vlc')" >&2
        echo "and run install.sh again, or use the portable launcher './play.sh' directly." >&2
    else
        echo "Please install VLC 3.0.x (e.g. 'sudo apt install vlc') and run install.sh again." >&2
    fi
    exit 1
fi

TARGET_DIR="$PLUGINS_DIR/video_filter"
TARGET_FILE="$TARGET_DIR/libvelflow_plugin.so"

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

echo "Installing VelFlow plugin into:"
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

ensure_dir() {
    if [ ! -d "$1" ]; then
        mkdir -p "$1"
        if [ -n "$TARGET_USER" ]; then
            chown "${TARGET_USER}${TARGET_GROUP:+:$TARGET_GROUP}" "$1" 2>/dev/null || true
        fi
    fi
}

# Enable the filter automatically in the invoking user's VLC config (vlcrc)
if [ -n "$TARGET_USER" ]; then
    CONFIG_BASE="$TARGET_HOME/.config"
else
    CONFIG_BASE="${XDG_CONFIG_HOME:-$TARGET_HOME/.config}"
fi
VLC_CONFIG_DIR="$CONFIG_BASE/vlc"
VLCRC="$VLC_CONFIG_DIR/vlcrc"
ensure_dir "$CONFIG_BASE"
ensure_dir "$VLC_CONFIG_DIR"

echo "Enabling VelFlow in $VLCRC..."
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

# Install the in-app VLC Lua extension (View -> VelFlow)
LUA_SRC="$HERE/velflow.lua"
if [ -f "$LUA_SRC" ]; then
    if [ -n "$TARGET_USER" ]; then
        DATA_BASE="$TARGET_HOME/.local/share"
    else
        DATA_BASE="${XDG_DATA_HOME:-$TARGET_HOME/.local/share}"
    fi
    EXT_DIR="$DATA_BASE/vlc/lua/extensions"
    ensure_dir "$DATA_BASE"
    ensure_dir "$DATA_BASE/vlc"
    ensure_dir "$DATA_BASE/vlc/lua"
    ensure_dir "$EXT_DIR"
    cp "$LUA_SRC" "$EXT_DIR/velflow.lua"
    chmod 644 "$EXT_DIR/velflow.lua"
    if [ -n "$TARGET_USER" ]; then
        chown "${TARGET_USER}${TARGET_GROUP:+:$TARGET_GROUP}" "$EXT_DIR/velflow.lua" 2>/dev/null || true
    fi
    echo "Installed VelFlow UI panel into $EXT_DIR/velflow.lua"
fi

echo ""
echo "[DONE] VelFlow is installed and enabled!"
echo "Just open any video in VLC normally."
echo "Open the VelFlow panel in VLC: View -> VelFlow"
echo "Advanced settings: Tools -> Preferences -> Show settings: All -> Video -> Filters -> VelFlow"
