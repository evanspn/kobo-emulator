#!/usr/bin/env python3
"""Convert fb0.raw (32bpp, R at byte 0) to a PNG. Pure stdlib.
usage: fb2png.py RAW OUT.png W H [rotate]   rotate = 0..3 (clockwise quarter turns)"""
import struct, sys, zlib, os

def to_png(raw, out, w, h, rot=0):
    data = open(raw, "rb").read(w * h * 4)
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
    open(tmp, "wb").write(png)
    os.replace(tmp, out)

if __name__ == "__main__":
    a = sys.argv
    to_png(a[1], a[2], int(a[3]), int(a[4]), int(a[5]) if len(a) > 5 else 0)
