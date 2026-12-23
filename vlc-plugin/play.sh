#!/bin/sh
# Plays videos in VLC with the development build of the plugin.
# Works from any folder and installs nothing.
#
#   play.sh [--anime] [--look] [--debug] VIDEO [VLC options]
#
#   --anime   for anime and cartoons: skips repeated drawings
#   --look    adds contrast and colour to normal (non-HDR) videos
#   --debug   shows what the plugin is doing
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
log=--quiet

case "$(uname -s)" in
    Darwin)
        plugin_file="$here/build/plugins/libvelflow_plugin.dylib"
        if command -v vlc >/dev/null 2>&1; then
            vlc_bin=vlc
        elif [ -x /Applications/VLC.app/Contents/MacOS/VLC ]; then
            vlc_bin=/Applications/VLC.app/Contents/MacOS/VLC
        else
            echo "VLC not found. Install VLC 3.0.x or add vlc to PATH." >&2
            exit 1
        fi
        ;;
    *)
        plugin_file="$here/build/plugins/libvelflow_plugin.so"
        vlc_bin=vlc
        ;;
esac

if [ ! -f "$plugin_file" ]; then
    echo "Plugin not built ($plugin_file missing). Build in $here first." >&2
    exit 1
fi

anime= look=
while :; do
    case $1 in
        # The anime mode shows the video a frame later, so delay sound to match
        --anime) anime="--smooth-motion=anime --audio-desync=50" ;;
        --look)  look="--smooth-look=0.6" ;;
        --debug) log=--verbose=1 ;;
        *) break ;;
    esac
    shift
done

if [ $# -eq 0 ]; then
    sed -n '2,9s/^# \{0,1\}//p' "$0"
    exit 1
fi

# $anime and $look are meant to split into separate options
VLC_PLUGIN_PATH="$here/build/plugins${VLC_PLUGIN_PATH:+:$VLC_PLUGIN_PATH}" \
    exec "$vlc_bin" "$log" --video-filter=postproc $anime $look "$@"
