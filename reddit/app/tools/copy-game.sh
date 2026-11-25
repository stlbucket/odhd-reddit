#!/bin/sh
# Copies the game's production build (the repo's dist/, from `pnpm build`) into public/game/, where the `game` entry
# point loads it, and adds two scripts to the copy, ahead of the game's own: the host config (src/host/, built here to
# host.js: it is what tells the game it is on Reddit; the game's src/ui/host.ts) and the error box (tools/error-box).
# public/game/ is never edited by hand or committed.
set -eu
here="$(cd "$(dirname "$0")/.." && pwd)"
dist="$here/../../dist"
[ -f "$dist/index.html" ] || { echo "no build at $dist: run 'pnpm build' in the game repo" >&2; exit 1; }
rm -rf "$here/public/game"
mkdir -p "$here/public/game"
cp -R "$dist/." "$here/public/game/"
cp "$here/tools/error-box/error-box.css" "$here/tools/error-box/error-box.js" "$here/public/game/"
(cd "$here" && npx vite build --config tools/vite.host.config.ts --logLevel warn)
[ -s "$here/public/game/host.js" ] || { echo "the host config was not built: public/game/host.js is missing" >&2; exit 1; }
sed -i.bak 's|</title>|</title><link rel="stylesheet" href="./error-box.css" /><script src="./error-box.js"></script><script src="./host.js"></script>|' "$here/public/game/index.html"
rm -f "$here/public/game/index.html.bak"
grep -q 'error-box.js' "$here/public/game/index.html" || { echo "could not add the error box to index.html" >&2; exit 1; }
# without it the game would run as the website does: ten games, the landscape page
grep -q '<script src="./host.js"></script>' "$here/public/game/index.html" || { echo "could not add the host config to index.html" >&2; exit 1; }
echo "copied $(du -sh "$here/public/game" | cut -f1) from dist to reddit/app/public/game"
