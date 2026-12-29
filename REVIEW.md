# Review guidelines

`/code-review` reads this file from the default branch. Important means: it can
delete or change something outside `.build/` and its own containers, it puts
firmware or personal data in this public repository, a command stops working,
or the emulator shows something a real Kobo would not without saying so.
Everything else is a nit.

## Do not report

- Limits already listed under README "Fidelity".
- Speed under qemu-user.

## Always check

- No firmware, library, font or image extracted from it is committed.
  `image/soname-links.txt` holds names only. No host path, username, hostname
  or device serial either.
- Shell runs on macOS's bash 3.2 with `set -u`: guard empty arrays, no
  `readlink -f`.
- `--name` and `--sample` are validated before they reach a path, and `rm -rf`
  is guarded against an empty variable.
- `start`, `stop`, `exec`, `tap` and `log` only touch containers labelled
  `kobo-emu=1`, and only a PID that is still a frame-publisher is killed.
- Downloads and base images stay pinned: the binfmt and debian images by
  digest, the QEMU source by sha256.
- `fb0.raw` and `fb0.seq` are written by temp file and rename, with `seq` last.
- `frame-publisher` exits when its container stops.
- Program flags after the first non-option pass through untouched.
- A change to a fake device matches the real driver, and any difference is
  noted under README "Fidelity".
