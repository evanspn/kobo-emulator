---
name: kobo-emu
description: Run a Kobo program in the emulated Kobo Libra Colour (real firmware userland, fake e-ink framebuffer and touch panel), drive it with taps and swipes at human speed, and screenshot it. Use for smoke tests of Kobo apps without a device, or to reproduce UI bugs.
---

# Driving the emulated Kobo

1. **Setup, once per machine.** If `.build/qemu/qemu-arm-fakedev` is missing or
   `docker image inspect "${KOBO_IMAGE:-kobo-libra-colour:4.46}"` fails, run
   `./setup.sh <firmware zip>`. Tell the user before you run it: it pulls Docker images,
   builds QEMU for a few minutes, and may run a privileged container that registers
   qemu-arm in the Docker VM's kernel.
   With no firmware zip available, stop and ask the user for its path. Never download
   Kobo firmware into a repo or commit it.
2. **Start.** Run `./kobo-emu start [--name N] [--sample DIR | --onboard DIR] [--env K=V] PROGRAM ARGS...`
   and wait for `first frame N`. If it prints `exited:`, read the log it shows.
   Options go before `PROGRAM`; everything after it goes to the program. For other
   commands put `--name N` before the positional arguments too: `./kobo-emu tap --name N X Y`.
3. **Drive one step at a time.**
   - Run `./kobo-emu tap X Y` in portrait pixels (1264x1680).
   - Then run `./kobo-emu shot <scratch dir>/stepN.png` and look at the image before
     choosing the next tap.
   - Leave a few seconds between steps so a human watching the Herdr panel can follow.
   - `no new frame` means the tap missed or the app ignored it. Report it, don't retry
     blindly.
4. **Report** each step with its screenshot. State which results the emulator can't
   speak to (kernel, radios, suspend, waveforms, speed; see README "Fidelity").
5. Run `./kobo-emu stop` (with the same `--name N`).

The Herdr panel (`herdr/install.sh`) shows the screen live. Don't switch the user's
Herdr layout, space or focus to show it: they open the panel themselves.

This repository is public. Keep host paths, usernames and machine names out of
committed files.
