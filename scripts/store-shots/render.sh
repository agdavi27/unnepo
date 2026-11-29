#!/bin/sh
# Renders the Chrome Web Store screenshots (1280x800) into docs/store/ from the real side panel, drawn light with
# made-up data (mock.js). Build the extension first (node extension/build.mjs), then start the server:
#   node scripts/store-shots/serve.mjs 43190 &
#   sh scripts/store-shots/render.sh
set -e
cd "$(dirname "$0")/../.."
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
PROFILE="$(mktemp -d)"
n=1
for scene in home game answers people tools; do
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-prefers-reduced-motion --force-device-scale-factor=1 --window-size=1280,800 \
    --virtual-time-budget=6000 --user-data-dir="$PROFILE" \
    --screenshot="docs/store/screenshot-$n.png" "http://127.0.0.1:43190/scripts/store-shots/frame.html?scene=$scene" 2>/dev/null
  echo "screenshot-$n.png: $scene"
  n=$((n + 1))
done
rm -rf "$PROFILE"
