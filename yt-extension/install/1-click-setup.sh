#!/bin/sh
# VelFlow YouTube Extension — 1-Click Browser Setup (Linux)
set -eu

HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
SRC="$HERE/extension"
[ -f "$SRC/manifest.json" ] || SRC="$HERE"
if [ ! -f "$SRC/manifest.json" ]; then
    echo "[ERROR] manifest.json not found next to 1-click-setup.sh." >&2
    exit 1
fi

DEST="${XDG_DATA_HOME:-$HOME/.local/share}/velflow/yt-extension"
rm -rf "$DEST"
mkdir -p "$DEST"
cp -R "$SRC"/. "$DEST"/

COPIED=0
if command -v wl-copy >/dev/null 2>&1; then
    printf '%s' "$DEST" | wl-copy && COPIED=1 || true
elif command -v xclip >/dev/null 2>&1; then
    printf '%s' "$DEST" | xclip -selection clipboard && COPIED=1 || true
elif command -v xsel >/dev/null 2>&1; then
    printf '%s' "$DEST" | xsel --clipboard --input && COPIED=1 || true
fi

echo "============================================================"
echo "  VelFlow YouTube Extension - 1-Click Browser Setup (Linux)"
echo "============================================================"
echo ""
echo "Extension copied to permanent folder:"
echo "  $DEST"
[ "$COPIED" -eq 1 ] && echo "(Path copied to your clipboard!)"
echo ""
echo "Next 2 clicks in Chrome / Brave / Edge:"
echo "  1. Open chrome://extensions and turn ON Developer mode."
echo "  2. Click 'Load unpacked' and select: $DEST"
