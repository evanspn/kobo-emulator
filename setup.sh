#!/usr/bin/env bash
# One-time setup for kobo-emu. Finished steps are skipped on re-runs (except binfmt,
# which is idempotent and lost when the Docker VM restarts).
#   ./setup.sh /path/to/kobo-update-4.46.23852.zip
# 1. arm binfmt (qemu-user) in the Docker VM
# 2. images $KOBO_IMAGE-base and $KOBO_IMAGE (default kobo-libra-colour:4.46) from the
#    firmware's KoboRoot.tgz
# 3. .build/qemu-arm-fakedev (qemu-arm with fake framebuffer + touch panel); delete it
#    to rebuild after editing qemu-fakedev/fakedev.c.inc
set -euo pipefail
D="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FW=${1:-${KOBO_FIRMWARE:-}}
SHA=3cf68dbae177c5402b5d2f033d0de1caf7aa30282e0d4f26972a04388e0f8791   # 4.46.23852, Libra Colour
IMG=${KOBO_IMAGE:-kobo-libra-colour:4.46}
docker info >/dev/null 2>&1 || { echo "Docker is not running (colima start / Docker Desktop)"; exit 1; }
echo "[*] arm emulation (binfmt)"; docker run --privileged --rm tonistiigi/binfmt --install arm >/dev/null
if ! docker image inspect "$IMG" >/dev/null 2>&1; then
  [ -f "$FW" ] || { echo "usage: $0 kobo-update-4.46.23852.zip   (see README.md: Requirements)"; exit 1; }
  got=$(shasum -a 256 "$FW" 2>/dev/null || sha256sum "$FW"); got=${got%% *}
  [ "$got" = "$SHA" ] || echo "warning: firmware sha256 $got differs from the tested 4.46.23852 build"
  W=$(mktemp -d "${TMPDIR:-/tmp}/kobo-fw.XXXXXX"); trap 'rm -rf "$W"' EXIT
  mkdir -p "$W/fw" "$W/ctx"; unzip -oq "$FW" KoboRoot.tgz -d "$W/fw"
  echo "[*] importing KoboRoot.tgz"; docker import --platform linux/arm/v7 "$W/fw/KoboRoot.tgz" "$IMG-base" >/dev/null
  cp "$D/image/Dockerfile" "$D/image/kobo-entry.sh" "$W/ctx/"
  while read -r link _ target; do
    [ -n "$link" ] || continue; mkdir -p "$W/ctx/links/$(dirname "$link")"; ln -sf "$target" "$W/ctx/links/$link"
  done < "$D/image/soname-links.txt"
  echo "[*] building $IMG"; docker build -q --platform linux/arm/v7 --build-arg BASE="$IMG-base" -t "$IMG" "$W/ctx" >/dev/null
fi
[ -x "$D/.build/qemu-arm-fakedev" ] || { echo "[*] building qemu-arm-fakedev (a few minutes)"; "$D/qemu-fakedev/build.sh"; }
echo "ready: ./kobo-emu start PROGRAM"
