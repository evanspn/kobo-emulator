#!/usr/bin/env bash
# Build a static qemu-arm (linux-user) with fakedev.c.inc wired into do_ioctl().
# Output: .build/qemu-arm-fakedev (host-architecture binary, run inside the
# armv7 container to start a guest under the fake devices).
set -euo pipefail
D="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
V=${QEMU_VERSION:-8.2.7}
# sha256 of the tarball; QEMU_SHA256 overrides it (set it when changing QEMU_VERSION).
SHA=${QEMU_SHA256:-}
if [ -z "$SHA" ]; then
  if [ "$V" = 8.2.7 ]; then SHA=1f0604f296ab9acb4854c054764a1ba408643fc299bd54a6500cccfaaca65b55
  else echo "warning: no QEMU_SHA256 given for qemu-$V; the download will not be verified" >&2; fi
fi
OUT="$D/../.build"; mkdir -p "$OUT"
docker run --rm -v "$D":/src:ro -v "$OUT":/out -w /build debian:bookworm sh -ec "
  apt-get update -qq >/dev/null
  apt-get install -y -qq build-essential ninja-build python3 python3-venv pkg-config wget xz-utils bzip2 \
    libglib2.0-dev libpcre2-dev zlib1g-dev flex bison >/dev/null
  wget -q https://download.qemu.org/qemu-$V.tar.xz
  if [ -n \"$SHA\" ]; then
    echo \"$SHA  qemu-$V.tar.xz\" | sha256sum -c --quiet - || { echo \"qemu-$V.tar.xz: sha256 mismatch\" >&2; exit 1; }
  fi
  tar xf qemu-$V.tar.xz && cd qemu-$V
  cp /src/fakedev.c.inc linux-user/fakedev.c.inc
  python3 - <<'PY'
p='linux-user/syscall.c'; s=open(p).read()
sig='static abi_long do_ioctl(int fd, int cmd, abi_long arg)\n{\n'
assert sig in s, 'do_ioctl signature changed'
s=s.replace(sig, '#include \"fakedev.c.inc\"\n'+sig+'    {\n        abi_long fake_ret;\n        if (fakedev_ioctl(fd, cmd, arg, &fake_ret)) {\n            return fake_ret;\n        }\n    }\n', 1)
open(p,'w').write(s)
PY
  ./configure --target-list=arm-linux-user --static --disable-system --disable-tools --disable-docs \
    --disable-werror --disable-capstone --disable-plugins >/dev/null
  ninja -C build qemu-arm >/dev/null
  cp build/qemu-arm /out/qemu-arm-fakedev
"
ls -la "$OUT/qemu-arm-fakedev"
