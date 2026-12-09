#!/usr/bin/env bash
# Dev database tunnel: localhost:3307 on the Mac -> MariaDB 127.0.0.1:3306 on the server.
#
#   scripts/tunnel.sh        run in the foreground (Ctrl-C to close)
#   scripts/tunnel.sh --bg   run in the background
#
# Does nothing if something already listens on 127.0.0.1:3307.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

PORT=3307
bg=0
case "${1:-}" in
  "") ;;
  --bg) bg=1 ;;
  -h|--help) sed -n '2,7p' "$0"; exit 0 ;;
  *) die "unknown option: $1" ;;
esac

if nc -z 127.0.0.1 "$PORT" >/dev/null 2>&1; then
  echo "127.0.0.1:$PORT already listening: nothing to do"
  exit 0
fi

opts=(-N -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -L "127.0.0.1:$PORT:127.0.0.1:3306")
if [ "$bg" = 1 ]; then
  ssh -f "${opts[@]}" "$HOST"
  echo "tunnel up in the background: 127.0.0.1:$PORT -> $HOST:3306"
else
  echo "tunnel: 127.0.0.1:$PORT -> $HOST:3306 (Ctrl-C to close)"
  exec ssh "${opts[@]}" "$HOST"
fi
