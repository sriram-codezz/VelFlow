#!/bin/sh
# Portable zero-install launcher for Smooth Motion & HDR on Linux.
# Works from any folder and installs nothing.
#
#   ./play.sh [--anime] [--look] [--debug] VIDEO [VLC options]
#
#   --anime   for anime and cartoons: skips repeated drawings
#   --look    adds contrast and colour to normal (non-HDR) videos
#   --debug   shows what the plugin is doing
set -eu

HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
PLUGIN_FILE="$HERE/libsmooth_plugin.so"

if [ ! -f "$PLUGIN_FILE" ]; then
    echo "[ERROR] libsmooth_plugin.so not found next to play.sh." >&2
    exit 1
fi

if ! command -v vlc >/dev/null 2>&1; then
    echo "[ERROR] VLC was not found in PATH. Install VLC 3.0.x first." >&2
    exit 1
fi

log=--quiet
anime=""
look=""

while [ $# -gt 0 ]; do
    case "$1" in
        # Anime mode shows the video a frame later, so delay audio to match
        --anime) anime="--smooth-motion=anime --audio-desync=50" ;;
        --look)  look="--smooth-look=0.6" ;;
        --debug) log=--verbose=1 ;;
        -h|--help)
            sed -n '2,9s/^# \{0,1\}//p' "$0"
            exit 0
            ;;
        *) break ;;
    esac
    shift
done

if [ $# -eq 0 ]; then
    sed -n '2,9s/^# \{0,1\}//p' "$0"
    exit 1
fi

# $anime and $look are intentionally unquoted to split into separate VLC options
# shellcheck disable=SC2086
VLC_PLUGIN_PATH="$HERE${VLC_PLUGIN_PATH:+:$VLC_PLUGIN_PATH}" \
    exec vlc "$log" --video-filter=postproc $anime $look "$@"
