#!/usr/bin/env bash
# Swap /srv/dondeturno/dondeturno with dondeturno.prev and restart.
# Running it again swaps back (roll forward).
#
#   scripts/rollback.sh
set -euo pipefail
source "$(dirname "$0")/lib.sh"

[ "${1:-}" = -h ] || [ "${1:-}" = --help ] && { sed -n '2,5p' "$0"; exit 0; }

say "Rolling back on $HOST"
ssh "$HOST" 'bash -s' <<EOF
set -eu
$remote_wait_ready
cd $APP_DIR
[ -f dondeturno.prev ] || { echo "    no dondeturno.prev: nothing to roll back to"; exit 1; }
ln -f dondeturno dondeturno.rb
mv -f dondeturno.prev dondeturno
mv -f dondeturno.rb dondeturno.prev
systemctl restart dondeturno
if wait_ready; then echo "    /readyz OK: previous binary running (the replaced one is now dondeturno.prev)"
else
  echo "    /readyz failed after $READY_WAIT s:"
  journalctl -u dondeturno -n 40 --no-pager | sed 's/^/    /'
  exit 1
fi
EOF
