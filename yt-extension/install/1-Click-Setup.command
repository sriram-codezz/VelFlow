#!/bin/sh
# VelFlow YouTube Extension — 1-Click Browser Setup (macOS)
set -eu

HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
SRC="$HERE/extension"
[ -f "$SRC/manifest.json" ] || SRC="$HERE"
if [ ! -f "$SRC/manifest.json" ]; then
    echo "[ERROR] manifest.json not found next to 1-Click-Setup.command." >&2
    exit 1
fi

DEST="$HOME/Library/Application Support/VelFlow/yt-extension"
rm -rf "$DEST"
mkdir -p "$DEST"
cp -R "$SRC"/. "$DEST"/

if command -v pbcopy >/dev/null 2>&1; then
    printf '%s' "$DEST" | pbcopy
fi

echo "============================================================"
echo "  VelFlow YouTube Extension - 1-Click Browser Setup (macOS)"
echo "============================================================"
echo ""
echo "Extension copied to permanent folder (and copied to clipboard):"
echo "  $DEST"
echo ""
echo "Next 2 clicks in Chrome / Brave / Edge:"
echo "  1. Open chrome://extensions (or brave://extensions / edge://extensions) and turn ON Developer mode."
echo "  2. Click 'Load unpacked', press Cmd+Shift+G, press Cmd+V, and hit Enter!"
echo ""
if [ -t 0 ]; then
    printf 'Press Enter to close...'
    read -r _ || true
fi
