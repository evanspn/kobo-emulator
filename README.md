# kobo-emulator

Run Kobo e-reader programs on a laptop against the device's real firmware userland,
with a fake e-ink framebuffer and a fake touch panel. Drive them with taps and swipes,
take screenshots, and watch the screen live in a Herdr side panel.

Built for testing KOReader-style apps that take over the screen (static or dynamically
linked armv7 binaries) without a device in hand.

Device profile: **Kobo Libra Colour** (monza, MediaTek MT8113T), firmware **4.46.23852**.

## Requirements

- Docker with a Linux VM: Docker Desktop, colima, or native Linux. Apple Silicon and
  x86_64 both work; armv7 code runs under qemu-user.
- `python3`, `unzip`.
- Your own copy of the firmware zip `kobo-update-4.46.23852.zip`
  (sha256 `3cf68dbae177c5402b5d2f033d0de1caf7aa30282e0d4f26972a04388e0f8791`).
  It is Kobo's software and is not redistributed here. The community index at
  <https://pgaskin.net/KoboStuff/kobofirmware.html> links Kobo's official downloads.

## Setup (once)

```sh
./setup.sh path/to/kobo-update-4.46.23852.zip
```

This step:
- installs arm binfmt in the Docker VM;
- imports the firmware's `KoboRoot.tgz` as the image `kobo-libra-colour:4.46`, adding the
  soname links that live on the device's base partition;
- builds `.build/qemu-arm-fakedev`: QEMU 8.2 linux-user plus
  [`qemu-fakedev/fakedev.c.inc`](qemu-fakedev/fakedev.c.inc). This takes a few minutes.

## Use

```sh
./kobo-emu start --sample Comics ./myapp --library /mnt/onboard/Comics
./kobo-emu tap 632 840          # portrait pixels (1264x1680); prints "frame N" or "no new frame"
./kobo-emu swipe 1000 840 200 840
./kobo-emu shot screen.png
./kobo-emu exec 'ls /mnt/onboard'
./kobo-emu log
./kobo-emu stop
```

- `--onboard DIR` copies your own files to `/mnt/onboard`, the user storage partition.
- `--sample DIR` adds a real comic: *Pepper&Carrot* episode 1 by David Revoy, CC BY 4.0,
  downloaded at start.
- `--env K=V` passes environment variables. `PRODUCT=monza` and
  `PLATFORM=mt8113t-ntx` are set the way the device sets them.
- `--name N` runs several devices side by side.

Paths given to `start` are copied in, never bind-mounted. Docker VMs often share only
some host folders, so a bind mount of an unshared path comes up empty.

## Herdr panel

```sh
herdr/install.sh
```

This installs the `kobo-screen` mod. `kobo-emu` then publishes every e-ink update to
it, and the panel shows the screen, the running device and its log. Add the panel to a
layout as a block whose mod is `kobo-screen`, for example in a layout's panel stack next
to `files` and `changes`. Clone your layout first with `herdr-app do layout.clone`.

To give it a toggle button in the top right next to Files/Changes, clone the
`sheet-tabs` mod (`herdr-app do mod.clone`) and append `"kobo"` to its list of enabled
panels. Use the clone as your layout's tabs block.

Set `KOBO_EMU_SCREEN=` (empty) to skip publishing, or set it to any PNG path to publish
somewhere else.

## How it works

Static binaries can't be reached by `LD_PRELOAD`, so the fake devices live inside
QEMU's syscall layer and apply to everything the guest runs:

- `/dev/fb0` is a plain file the program mmaps.
  - `FBIOGET_VSCREENINFO` and `FSCREENINFO` describe a 1264x1680 32bpp panel.
  - `FBIOPUT_VSCREENINFO` takes the rotation.
  - Each MTK hwtcon update (`'F'` 0x2e) copies the frame to `fb0.raw` and bumps `fb0.seq`.
- `/dev/input/event1` is a FIFO that answers `EVIOCGBIT`/`EVIOCGABS` as a multitouch panel.
  - `tools/touch-events.py` writes 32-bit `input_event`s into it.
  - It converts screen pixels to the panel's raw axes, which are rotated against the
    portrait screen (swap X/Y, mirror raw X).

## Fidelity

The program's code is real armv7 code, and the firmware's own libraries run under
qemu-user. The rest is not the device:

- **Kernel**: the Docker VM's Linux, not Kobo's MediaTek 4.9 kernel. There are no
  wmt/Wi-Fi/Bluetooth drivers, no suspend, and no battery, frontlight or `ntx_event`
  sysfs.
- **Display**: updates complete instantly. There is no waveform timing, no ghosting and
  no Kaleido colour filter: you see the RGB the program drew, not what the panel would
  show.
- **Touch**: one finger, synthetic timing.
- **Speed**: qemu-user on a laptop, not a Cortex-A53, so timings say nothing about the
  device.

Use it for UI flows, rendering and regressions. Anything involving the kernel, radios,
power or panel physics still needs a device.

## Licence

MIT for this repository's code. The sample comic is CC BY 4.0 (David Revoy) and is
downloaded, not stored here. Kobo firmware is not included.
