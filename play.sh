#!/bin/sh
# Plays videos in VLC with the development build of the plugin.
# Works from any folder and installs nothing.
#
#   play.sh [--anime] [--look] [--debug] VIDEO [VLC options]
#
#   --anime   for anime and cartoons: skips repeated drawings
#   --look    adds contrast and colour to normal (non-HDR) videos
#   --debug   shows what the plugin is doing
here=$(dirname "$(readlink -f "$0")")
log=--quiet

if [ ! -f "$here/build/plugins/libsmooth_plugin.so" ]; then
    echo "Plugin not built. Run 'make' in $here first." >&2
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
    exec vlc "$log" --video-filter=postproc $anime $look "$@"
