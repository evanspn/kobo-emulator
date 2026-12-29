# kobo-emulator: agent notes

Run Kobo programs against real Kobo firmware userland in Docker; QEMU fakes the
framebuffer and touch panel. See README.md. To drive a device, use the `kobo-emu` skill
(`.claude/skills/kobo-emu`).

## Setup

```sh
./setup.sh path/to/kobo-update-4.46.23852.zip   # binfmt, image $KOBO_IMAGE (+ -base), .build/qemu/qemu-arm-fakedev
herdr/install.sh                                # optional: Herdr panel
./kobo-emu start --sample Comics PROGRAM ARGS... # options before PROGRAM; its args pass through
```

`KOBO_IMAGE` defaults to `kobo-libra-colour:4.46`. After editing
`qemu-fakedev/fakedev.c.inc`, delete `.build/qemu/qemu-arm-fakedev` and re-run `./setup.sh`.

## Rules

- Never commit firmware or anything extracted from it, including the image, libraries
  or fonts. `image/soname-links.txt` holds names only.
- This repository is public. No host paths, usernames, hostnames or device serials in
  committed files.
- Fake devices live in `qemu-fakedev/fakedev.c.inc`. Keep them matching what the real
  driver returns, and note any deliberate difference under README "Fidelity".
- Don't overstate fidelity. A pass here says nothing about kernel, radio, power or
  panel behaviour.

## Reviews and merges

- `/code-review` reads `REVIEW.md` from the default branch. Update it in the PR
  that changes a rule or fixes a bug it should have caught.
- Merge once `/code-review` finds nothing important. There is no CI, so first run
  `bash -n` on the changed shell scripts, `python3 -m py_compile` on the changed
  tools, and `./kobo-emu start --sample Comics PROGRAM`, then `shot`, for a change
  to what runs. If Docker or the firmware isn't there, say that part is untested.
- Nothing deploys. After a merge, check that `main` holds the change and passes the
  same checks. If it doesn't, revert first, then fix.
