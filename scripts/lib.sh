# Shared helpers for scripts/*.sh. Sourced, not run.
# Override the SSH host with DT_SSH_HOST (default: dondeturno).

HOST=${DT_SSH_HOST:-dondeturno}
APP_DIR=/srv/dondeturno
REPO_ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)

die() { printf 'error: %s\n' "$*" >&2; exit 1; }
say() { printf '==> %s\n' "$*"; }

# Quote one argument for a POSIX shell (single quotes).
shq() { printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")"; }

# Remote check run by deploy.sh and rollback.sh after a restart: waits up to
# READY_WAIT seconds for /readyz on the local health listener.
READY_WAIT=${DT_READY_WAIT:-30}
remote_wait_ready='
wait_ready() {
  i=0
  while [ "$i" -lt '"$READY_WAIT"' ]; do
    if curl -sf -m 2 http://127.0.0.1:8081/readyz >/dev/null; then return 0; fi
    i=$((i + 1)); sleep 1
  done
  return 1
}
'
