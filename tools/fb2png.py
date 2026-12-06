#!/usr/bin/env python3
"""Convert fb0.raw (32bpp, R at byte 0) to a PNG. Pure stdlib.
usage: fb2png.py RAW OUT.png W H [rotate]   rotate = 0..3 (clockwise quarter turns)"""
import os, stat, struct, sys, zlib

MAX_DIM = 4096  # larger than any Kobo panel; keeps memory use bounded

def read_raw(raw, n):
    # Refuse symlinks and anything that is not a regular file (FIFOs, devices).
    fd = os.open(raw, os.O_RDONLY | os.O_NOFOLLOW | getattr(os, "O_NONBLOCK", 0))
    try:
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            raise ValueError(f"{raw}: not a regular file")
        with os.fdopen(fd, "rb") as f:
            fd = None
            return f.read(n)
    finally:
        if fd is not None:
            os.close(fd)

def to_png(raw, out, w, h, rot=0):
    if not (0 < w <= MAX_DIM and 0 < h <= MAX_DIM):
        raise ValueError(f"bad size {w}x{h} (1..{MAX_DIM})")
    data = read_raw(raw, w * h * 4)
    if len(data) < w * h * 4:
        raise ValueError(f"{raw}: {len(data)} bytes, need {w * h * 4} for {w}x{h}")
    # drop alpha, keep RGB rows
    rows = [data[y * w * 4:(y + 1) * w * 4] for y in range(h)]
    px = [bytes(r[i] for i in range(len(r)) if i % 4 != 3) for r in rows]
    for _ in range(rot % 4):  # rotate 90 deg clockwise
        w, h = h, w
        px = [b"".join(px[len(px) - 1 - x][y * 3:y * 3 + 3] for x in range(w)) for y in range(h)]
    def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    body = zlib.compress(b"".join(b"\0" + r for r in px), 3)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", body) + chunk(b"IEND", b"")
    tmp = out + ".tmp"
    with open(tmp, "wb") as f:
        f.write(png)
    os.replace(tmp, out)

if __name__ == "__main__":
    a = sys.argv
    if len(a) not in (5, 6):
        sys.exit(__doc__.splitlines()[1])
    try:
        to_png(a[1], a[2], int(a[3]), int(a[4]), int(a[5]) if len(a) > 5 else 0)
    except (OSError, ValueError) as e:
        sys.exit(f"fb2png: {e}")
