#!/bin/bash
# Double-click this file once: it builds the real "TT Desk" app and puts it in your Applications folder.
# After that, open TT Desk like any other app (Launchpad, Finder → Applications, or the Dock).
cd "$(dirname "$0")" || exit 1
echo ""
echo "=== TT Desk: building the Mac app. The first time takes a few minutes, please wait... ==="
echo ""

if ! command -v npm >/dev/null 2>&1; then
  echo "Node.js is not installed. Download it from https://nodejs.org, install it, then double-click this file again."
  read -r -p "Press Enter to close."
  exit 1
fi

fail() {
  echo ""
  echo "Something went wrong (see the messages above). Send a screenshot of this window."
  read -r -p "Press Enter to close."
  exit 1
}

if [ ! -d node_modules/electron ]; then
  npm install || fail
fi

if [ "$(uname -m)" = "arm64" ]; then ARCH=--arm64; else ARCH=--x64; fi
node scripts/fetch-tools.mjs --platform=darwin || fail
npx electron-builder --mac dir $ARCH --publish never || fail

APP="$(find dist -maxdepth 2 -name 'TT Desk.app' -type d | head -1)"
[ -n "$APP" ] || fail

DEST="/Applications"
if [ ! -w "$DEST" ]; then
  DEST="$HOME/Applications"
  mkdir -p "$DEST"
fi
# keep the previous build in the Trash instead of deleting it
if [ -d "$DEST/TT Desk.app" ]; then
  mv "$DEST/TT Desk.app" "$HOME/.Trash/TT Desk old $(date +%Y%m%d-%H%M%S).app"
fi
ditto "$APP" "$DEST/TT Desk.app" || fail

echo ""
echo "=== Done! TT Desk is now in $DEST ==="
echo "Open it from Launchpad or Finder → Applications. You can close this window."
open "$DEST/TT Desk.app"
