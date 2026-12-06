#!/usr/bin/env bash
# One-time setup for kobo-emu. Finished steps are skipped on re-runs (binfmt is checked
# every run, since the Docker VM forgets it on restart).
#   ./setup.sh path/to/kobo-update-4.46.23852.zip
# 1. arm binfmt (qemu-user) in the Docker VM: when arm binaries don't run yet, runs the
#    privileged tonistiigi/binfmt container (pinned by digest), which registers qemu-arm
#    in the Docker VM's kernel
# 2. images $KOBO_IMAGE-base and $KOBO_IMAGE (default kobo-libra-colour:4.46) from the
#    firmware's KoboRoot.tgz
# 3. .build/qemu/qemu-arm-fakedev (qemu-arm with fake framebuffer + touch panel); delete it
#    to rebuild after editing qemu-fakedev/fakedev.c.inc
set -euo pipefail
D="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FW=${1:-${KOBO_FIRMWARE:-}}
SHA=3cf68dbae177c5402b5d2f033d0de1caf7aa30282e0d4f26972a04388e0f8791   # 4.46.23852, Libra Colour
IMG=${KOBO_IMAGE:-kobo-libra-colour:4.46}
docker info >/dev/null 2>&1 || { echo "Docker is not running (colima start / Docker Desktop)"; exit 1; }
BINFMT=tonistiigi/binfmt@sha256:400a4873b838d1b89194d982c45e5fb3cda4593fbfd7e08a02e76b03b21166f0
# Skip binfmt when an arm image we already have runs (no new image is pulled for the check).
arm_runs() {
  local i
  for i in "$IMG" "$IMG-base"; do
    docker image inspect "$i" >/dev/null 2>&1 || continue
    docker run --rm --platform linux/arm/v7 --entrypoint /bin/busybox "$i" true >/dev/null 2>&1 && return 0
  done
  return 1
}
if arm_runs; then echo "[*] arm emulation (binfmt): already working"
else
  echo "[*] arm emulation (binfmt): registering qemu-arm in the Docker VM (privileged container)"
  docker run --privileged --rm "$BINFMT" --install arm >/dev/null
fi
if ! docker image inspect "$IMG" >/dev/null 2>&1; then
  [ -f "$FW" ] || { echo "usage: $0 kobo-update-4.46.23852.zip   (see README.md: Requirements)"; exit 1; }
  got=$(shasum -a 256 "$FW" 2>/dev/null || sha256sum "$FW"); got=${got%% *}
  if [ "$got" != "$SHA" ]; then
    echo "warning: firmware sha256 $got is not the tested 4.46.23852 Libra Colour build ($SHA)."
    echo "warning: other firmware builds are untested; continuing anyway."
  fi
  W=$(mktemp -d "${TMPDIR:-/tmp}/kobo-fw.XXXXXX"); trap 'rm -rf "${W:?}"' EXIT
  mkdir -p "$W/fw" "$W/ctx"; unzip -oq "$FW" KoboRoot.tgz -d "$W/fw"
  echo "[*] importing KoboRoot.tgz"; docker import --platform linux/arm/v7 "$W/fw/KoboRoot.tgz" "$IMG-base" >/dev/null
  cp "$D/image/Dockerfile" "$D/image/kobo-entry.sh" "$W/ctx/"
  while read -r link _ target; do
    [ -n "$link" ] || continue; mkdir -p "$W/ctx/links/$(dirname "$link")"; ln -sf "$target" "$W/ctx/links/$link"
  done < "$D/image/soname-links.txt"
  echo "[*] building $IMG"; docker build -q --platform linux/arm/v7 --build-arg BASE="$IMG-base" -t "$IMG" "$W/ctx" >/dev/null
fi
[ -x "$D/.build/qemu/qemu-arm-fakedev" ] || { echo "[*] building qemu-arm-fakedev (a few minutes)"; "$D/qemu-fakedev/build.sh"; }
echo "ready: ./kobo-emu start PROGRAM"
