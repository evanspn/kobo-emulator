#!/usr/bin/env bash
# Install the kobo-screen panel mod into Herdr. kobo-emu then publishes frames to it.
#   herdr/install.sh            (HERDR_CONFIG overrides ~/.config/herdr-app)
set -euo pipefail
D="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CFG=${HERDR_CONFIG:-$HOME/.config/herdr-app}
mkdir -p "$CFG/mods/kobo-screen"
cp "$D/kobo-screen/main.js" "$D/kobo-screen/mod.json" "$D/kobo-screen/kobo.svg" "$CFG/mods/kobo-screen/"
command -v herdr-app >/dev/null && herdr-app check "$CFG/mods/kobo-screen" || true
echo "installed $CFG/mods/kobo-screen. Add it to a layout: see README.md, Herdr panel"
