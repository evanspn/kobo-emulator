#!/usr/bin/env bash
# Install the kobo-screen panel mod into Herdr. kobo-emu then publishes frames to it.
#   herdr/install.sh            (always ~/.config/herdr-app: the panel mod reads that path)
set -euo pipefail
D="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CFG=$HOME/.config/herdr-app
mkdir -p "$CFG/mods/kobo-screen"
cp "$D/kobo-screen/main.js" "$D/kobo-screen/mod.json" "$D/kobo-screen/kobo.svg" "$CFG/mods/kobo-screen/"
# The panel taps/swipes through this checkout's kobo-emu; tell it where that is.
printf '%s\n' "$(cd "$D/.." && pwd)/kobo-emu" > "$CFG/mods/kobo-screen/kobo-emu.path"
command -v herdr-app >/dev/null && herdr-app check "$CFG/mods/kobo-screen" || true
echo "installed $CFG/mods/kobo-screen. Add it to a layout: see README.md, Herdr panel"
