#!/bin/sh
# Copies the game's production build (the repo's dist/, from `pnpm build`) into public/game/, where the `game` entry
# point loads it, and adds the error box (tools/error-box) to the copy. public/game/ is never edited by hand or committed.
set -eu
here="$(cd "$(dirname "$0")/.." && pwd)"
dist="$here/../../dist"
[ -f "$dist/index.html" ] || { echo "no build at $dist: run 'pnpm build' in the game repo" >&2; exit 1; }
rm -rf "$here/public/game"
mkdir -p "$here/public/game"
cp -R "$dist/." "$here/public/game/"
cp "$here/tools/error-box/error-box.css" "$here/tools/error-box/error-box.js" "$here/public/game/"
sed -i.bak 's|</title>|</title><link rel="stylesheet" href="./error-box.css" /><script src="./error-box.js"></script>|' "$here/public/game/index.html"
rm -f "$here/public/game/index.html.bak"
grep -q 'error-box.js' "$here/public/game/index.html" || { echo "could not add the error box to index.html" >&2; exit 1; }
echo "copied $(du -sh "$here/public/game" | cut -f1) from dist to reddit/app/public/game"
