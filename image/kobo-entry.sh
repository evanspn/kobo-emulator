#!/bin/busybox sh
# Overlay any files staged under /patch onto the rootfs (mirror the rootfs layout),
# then exec the requested command. This is the edit->run loop: no image rebuild needed.
if [ -d /patch ]; then
  cd /patch 2>/dev/null && for f in $(find . -type f 2>/dev/null); do
    rel="${f#./}"; mkdir -p "/$(dirname "$rel")" 2>/dev/null; cp -f "/patch/$rel" "/$rel"
  done
  cd / 2>/dev/null
fi
[ "$#" -eq 0 ] && exec /bin/busybox sh
exec "$@"
