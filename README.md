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
- The repository checkout must be in a folder the Docker VM shares with the host,
  because `kobo-emu` bind-mounts folders under the repo's `.build/` into the container. colima shares
  `$HOME` by default; Docker Desktop shares `/Users` on macOS.
- `bash` (macOS's bash 3.2 is fine), `python3`, `unzip`, and `shasum` or `sha256sum`.
- Network access during setup: Docker Hub images `tonistiigi/binfmt` and
  `debian:bookworm` (both pinned by digest in `setup.sh` and `qemu-fakedev/build.sh`),
  and `download.qemu.org` (the QEMU source, checked against a pinned sha256). `--sample`
  downloads from `peppercarrot.com` on first use and caches the pages in `.build/cache/`.
- A few GB of free disk for the QEMU build.
- Your own copy of the firmware zip `kobo-update-4.46.23852.zip`
  (sha256 `3cf68dbae177c5402b5d2f033d0de1caf7aa30282e0d4f26972a04388e0f8791`).
  It is Kobo's software and is not redistributed here. The community index at
  <https://pgaskin.net/KoboStuff/kobofirmware.html> links Kobo's official downloads.

## Setup (once)

```sh
./setup.sh path/to/kobo-update-4.46.23852.zip
```

This step:
- checks that the Docker VM runs arm binaries. If not, it runs `tonistiigi/binfmt` as a
  **privileged** container, which registers qemu-arm as a binfmt_misc handler in the
  Docker VM's kernel (system-wide in that VM; the VM forgets it on restart, so re-run
  `setup.sh` then);
- imports the firmware's `KoboRoot.tgz` as the image `kobo-libra-colour:4.46-base`, then
  builds `kobo-libra-colour:4.46` on top of it, adding the soname links that live on the
  device's base partition;
- builds `.build/qemu/qemu-arm-fakedev`: QEMU 8.2 linux-user plus
  [`qemu-fakedev/fakedev.c.inc`](qemu-fakedev/fakedev.c.inc). This takes a few minutes.

Re-running `setup.sh` skips finished steps. To rebuild QEMU after editing
`fakedev.c.inc`, delete `.build/qemu/qemu-arm-fakedev` and run it again. To remove everything,
delete `.build/` and both images (`docker rmi kobo-libra-colour:4.46 kobo-libra-colour:4.46-base`,
or the `KOBO_IMAGE` tag you used and its `-base`).

## Use

```sh
./kobo-emu start --sample Comics ./myapp --library /mnt/onboard/Comics
./kobo-emu tap 632 840          # portrait pixels (1264x1680); prints "frame N" or "no new frame"
./kobo-emu swipe 1000 840 200 840
./kobo-emu shot screen.png
./kobo-emu exec 'ls /mnt/onboard'   # all args are joined into one shell command line
./kobo-emu log
./kobo-emu stop
./kobo-emu restart              # start again with the last start's program, args and options
./kobo-emu ls                   # devices: NAME, state, detail, restartable (tab-separated)
./kobo-emu help
```

Options go before positional arguments: `./kobo-emu start --name a --env K=V ./myapp ...`,
`./kobo-emu tap --name a 632 840` (or `./kobo-emu --name a tap 632 840`). Option parsing
stops at the first non-option, so everything from `PROGRAM` on is passed to the program
untouched, including flags such as `--env` or `--name`. `--` also ends the options, for a
program whose name starts with `-`.

- `--onboard DIR` copies your own files to `/mnt/onboard`, the user storage partition.
- `--sample DIR` adds a real comic at `/mnt/onboard/DIR` (relative, no `..`):
  *Pepper&Carrot* episode 1 by David Revoy, CC BY 4.0, downloaded on first use and cached
  in `.build/cache/sample/`.
- `--env K=V` passes environment variables. `PRODUCT=monza` and
  `PLATFORM=mt8113t-ntx` are set the way the device sets them.
- `--name N` runs several devices side by side. `N` is a Docker container name
  (`[a-zA-Z0-9][a-zA-Z0-9_.-]*`). `kobo-emu` only starts over, stops or drives
  containers it created (label `kobo-emu=1`) and refuses a same-named container that
  lacks the label.

The paths you give to `start` (`PROGRAM`, `--onboard DIR`) are copied into the repo's
`.build/work/`, so they can live anywhere. Only folders under the repo's own `.build/`
are bind-mounted (`qemu/` read-only, the device's `work/NAME/` copies and `out/NAME/`),
which is why the checkout must be in a folder the Docker VM shares (see Requirements); an
unshared path would mount as an empty directory.

`start` saves its invocation (absolute paths, one NUL-separated argument each) to
`.build/work/NAME.start`, which `restart` replays; `KOBO_*` variables come from the
environment `restart` runs in. If the program exits before its first frame, `start`
stops waiting, prints the exit status and the log, and fails. `tap` and `swipe` also fail
when the device stops while they wait.

### Environment variables

| Variable | Used by | Default | Meaning |
| --- | --- | --- | --- |
| `KOBO_IMAGE` | `setup.sh`, `kobo-emu` | `kobo-libra-colour:4.46` | Device image tag. Setup also creates `$KOBO_IMAGE-base`. |
| `KOBO_FIRMWARE` | `setup.sh` | none | Firmware zip path, when not given as the argument. |
| `KOBO_EMU_OUT` | `kobo-emu` | `.build/out/NAME` | Where frames land (`fb0.raw`, `fb0.seq`). |
| `KOBO_EMU_SCREEN` | `kobo-emu` | the Herdr panel's `screen.png`, if installed | Publish every frame as this PNG. Set it empty to turn publishing off. |

## Herdr panel

```sh
herdr/install.sh
```

This installs the `kobo-screen` mod into `~/.config/herdr-app/mods/kobo-screen`. That
location is fixed: the panel reads its screen image from there, so the install script and
`kobo-emu` always use it. `kobo-emu` then publishes every e-ink update to
it, and the panel shows the screen, the running device and its log. Add the panel to a
layout as a block whose mod is `kobo-screen`, for example in a layout's panel stack next
to `files` and `changes`. Clone your layout first with `herdr-app do layout.clone`.

To give it a toggle button in the top right next to Files/Changes, clone the
`sheet-tabs` mod (`herdr-app do mod.clone`) and append `"kobo"` to its list of enabled
panels. Use the clone as your layout's tabs block.

Set `KOBO_EMU_SCREEN=` (empty) to skip publishing, or set it to any PNG path to publish
somewhere else. The publisher is a small background process per device; it stops with
`kobo-emu stop`, and on its own within a few seconds once the container is no longer
running (it exited, or was removed some other way).

### Interacting

Click the screen in the panel to tap the device at that point; click and drag to swipe.
Above the screen are Stop, Restart (Start for a stopped device `restart` can bring back),
Screenshot (saves `.build/shots/NAME-TIMESTAMP.png`) and Debug (a longer, unfiltered
log, the container's exit details, and a Frame # button). The status line shows each
action's result. A device that has exited gets a red dot, its exit status and its log.
With several devices, a selector picks the one the panel controls. The screen image is
shared, though, so it shows whichever device drew last. The panel runs this checkout's
`kobo-emu`, whose path `herdr/install.sh` records in the mod folder (`kobo-emu.path`), so
re-run the install script after moving the checkout. There is no hardware power or home
key: the fake input device only reports touch.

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
