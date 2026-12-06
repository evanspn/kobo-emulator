#!/usr/bin/env python3
"""Emit raw 32-bit Linux input_event structs (multitouch protocol B) on stdout.
usage: touch-events.py tap X Y | swipe X1 Y1 X2 Y2"""
import struct, sys, time
EV_SYN, EV_KEY, EV_ABS = 0, 1, 3
ABS_X, ABS_Y, MT_SLOT, MT_X, MT_Y, MT_ID, BTN_TOUCH = 0x00, 0x01, 0x2f, 0x35, 0x36, 0x39, 0x14a
out = sys.stdout.buffer
def ev(t, c, v):
    now = time.time()
    out.write(struct.pack("<iiHHi", int(now), int((now % 1) * 1e6), t, c, v))
def syn(): ev(EV_SYN, 0, 0); out.flush()
def down(x, y, tid):
    ev(EV_ABS, MT_SLOT, 0); ev(EV_ABS, MT_ID, tid); ev(EV_ABS, MT_X, x); ev(EV_ABS, MT_Y, y)
    ev(EV_ABS, ABS_X, x); ev(EV_ABS, ABS_Y, y); ev(EV_KEY, BTN_TOUCH, 1); syn()
def move(x, y):
    ev(EV_ABS, MT_X, x); ev(EV_ABS, MT_Y, y); ev(EV_ABS, ABS_X, x); ev(EV_ABS, ABS_Y, y); syn()
def up():
    ev(EV_ABS, MT_ID, -1); ev(EV_KEY, BTN_TOUCH, 0); syn()
# Callers give SCREEN pixels (portrait 1264x1680). Convert to raw panel coords for the
# fake panel (max_x=1263, max_y=1679). The panel's raw axes are rotated against the
# portrait screen; this is the monza mapping apps use (swap X/Y, mirror raw X):
#   screen_x = scale(raw_y, max_y, W), screen_y = scale(max_x - raw_x, max_x, H)
W, H, MAXX, MAXY = 1264, 1680, 1263, 1679
def raw(sx, sy):
    return MAXX - round(sy * MAXX / (H - 1)), round(sx * MAXY / (W - 1))
USAGE = "usage: touch-events.py tap X Y | swipe X1 Y1 X2 Y2"
a = sys.argv[1:]
if not a or a[0] not in ("tap", "swipe") or len(a) != {"tap": 3, "swipe": 5}[a[0]] \
        or not all(v.isdigit() for v in a[1:]):
    sys.exit(USAGE)
if any(int(v) >= (W if i % 2 == 0 else H) for i, v in enumerate(a[1:])):
    sys.exit(f"{USAGE}  (X < {W}, Y < {H})")
tid = int(time.time()) % 60000
if a[0] == "tap":
    x, y = raw(int(a[1]), int(a[2])); down(x, y, tid); time.sleep(0.08); up()
elif a[0] == "swipe":
    (x1, y1), (x2, y2) = raw(int(a[1]), int(a[2])), raw(int(a[3]), int(a[4])); down(x1, y1, tid)
    for i in range(1, 11):
        time.sleep(0.03); move(x1 + (x2 - x1) * i // 10, y1 + (y2 - y1) * i // 10)
    up()
