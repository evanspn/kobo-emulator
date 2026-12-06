#!/usr/bin/env bash
# Build a static qemu-arm (linux-user) with fakedev.c.inc wired into do_ioctl().
# Output: .build/qemu/qemu-arm-fakedev (host-architecture binary, run inside the
# armv7 container to start a guest under the fake devices).
#   QEMU_VERSION=x.y.z      build another QEMU release (default: the pinned one below)
#   QEMU_SHA256=...         sha256 of qemu-$QEMU_VERSION.tar.xz (required for other versions)
#   QEMU_ALLOW_UNVERIFIED=1 build another version without a checksum (not recommended)
set -euo pipefail
D="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PINNED_V=8.2.7
PINNED_SHA=1f0604f296ab9acb4854c054764a1ba408643fc299bd54a6500cccfaaca65b55
# debian:bookworm, pinned by digest (multi-arch index).
BUILDER=debian:bookworm@sha256:1d04200c2ece1d4d75a2a6f8e11ebce7d86a2ae28b34bb2c9cbb3ee9f4953e75
V=${QEMU_VERSION:-$PINNED_V}
SHA=${QEMU_SHA256:-}
case $V in *[!0-9.]*|'') echo "QEMU_VERSION must look like 8.2.7" >&2; exit 1;; esac
if [ -z "$SHA" ]; then
  if [ "$V" = "$PINNED_V" ]; then SHA=$PINNED_SHA
  elif [ "${QEMU_ALLOW_UNVERIFIED:-}" = 1 ]; then
    echo "warning: no QEMU_SHA256 for qemu-$V; the download will not be verified" >&2
  else
    echo "qemu-$V is not the pinned $PINNED_V: set QEMU_SHA256 to its tarball's sha256" >&2
    echo "(or QEMU_ALLOW_UNVERIFIED=1 to build it unverified)" >&2
    exit 1
  fi
fi
case $SHA in *[!0-9a-f]*) echo "QEMU_SHA256 must be a lowercase hex sha256" >&2; exit 1;; esac
OUT="$D/../.build/qemu"; mkdir -p "$OUT"
docker run --rm -e V="$V" -e SHA="$SHA" -v "$D":/src:ro -v "$OUT":/out -w /build "$BUILDER" sh -ec '
  apt-get update -qq >/dev/null
  apt-get install -y -qq build-essential ninja-build python3 python3-venv pkg-config wget xz-utils bzip2 \
    libglib2.0-dev libpcre2-dev zlib1g-dev flex bison >/dev/null
  wget -q "https://download.qemu.org/qemu-$V.tar.xz"
  if [ -n "$SHA" ]; then
    echo "$SHA  qemu-$V.tar.xz" | sha256sum -c --quiet - || { echo "qemu-$V.tar.xz: sha256 mismatch" >&2; exit 1; }
  fi
  tar xf "qemu-$V.tar.xz" && cd "qemu-$V"
  cp /src/fakedev.c.inc linux-user/fakedev.c.inc
  python3 - <<"PY"
p="linux-user/syscall.c"; s=open(p).read()
sig="static abi_long do_ioctl(int fd, int cmd, abi_long arg)\n{\n"
assert sig in s, "do_ioctl signature changed"
s=s.replace(sig, "#include \"fakedev.c.inc\"\n"+sig+"    {\n        abi_long fake_ret;\n        if (fakedev_ioctl(fd, cmd, arg, &fake_ret)) {\n            return fake_ret;\n        }\n    }\n", 1)
open(p,"w").write(s)
PY
  ./configure --target-list=arm-linux-user --static --disable-system --disable-tools --disable-docs \
    --disable-werror --disable-capstone --disable-plugins >/dev/null
  ninja -C build qemu-arm >/dev/null
  cp build/qemu-arm /out/qemu-arm-fakedev.tmp && mv -f /out/qemu-arm-fakedev.tmp /out/qemu-arm-fakedev
'
ls -la "$OUT/qemu-arm-fakedev"
