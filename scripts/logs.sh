#!/usr/bin/env bash
# Show DondeTurno logs from journald on the server.
#
#   scripts/logs.sh              last 50 lines
#   scripts/logs.sh -n 200       last 200 lines
#   scripts/logs.sh -f           follow (Ctrl-C to stop)
#   scripts/logs.sh --backup     the backup job instead of the app
#   scripts/logs.sh -- --since "1 hour ago"   extra journalctl options after --
set -euo pipefail
source "$(dirname "$0")/lib.sh"

unit=dondeturno.service
lines=50
follow=0
extra=()
while [ $# -gt 0 ]; do
  case "$1" in
    -f|--follow) follow=1 ;;
    -n) shift; lines=${1:?-n needs a number} ;;
    --backup) unit=dondeturno-backup.service ;;
    -h|--help) sed -n '2,8p' "$0"; exit 0 ;;
    --) shift; extra=("$@"); break ;;
    *) die "unknown option: $1" ;;
  esac
  shift
done
[[ "$lines" =~ ^[0-9]+$ ]] || die "-n needs a number"

cmd="journalctl -u $unit -n $lines --no-pager"
for a in "${extra[@]+"${extra[@]}"}"; do cmd+=" $(shq "$a")"; done
if [ "$follow" = 1 ]; then
  exec ssh -t "$HOST" "$cmd -f"
else
  exec ssh "$HOST" "$cmd"
fi
