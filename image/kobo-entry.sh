#!/bin/busybox sh
# Run the requested command, or a shell when none is given.
[ "$#" -eq 0 ] && exec /bin/busybox sh
exec "$@"
