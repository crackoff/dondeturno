#!/usr/bin/env bash
# First-time (and repeatable) server setup for DondeTurno over SSH.
#
#   scripts/server-setup.sh [--dry-run] [--yes] <origin.pem> <origin-key.pem> <run.sh>
#
#   <origin.pem>      Cloudflare Origin certificate (PEM)
#   <origin-key.pem>  its private key (PEM)
#   <run.sh>          your filled-in copy of deploy/run.sh.example
#
#   --dry-run  print the commands, run nothing (no SSH at all)
#   --yes      do not ask before changing the server
#
# Idempotent: safe to run again (e.g. to replace run.sh or the certificate).
# Installs no packages. SSH host: dondeturno (override with DT_SSH_HOST).
set -euo pipefail
source "$(dirname "$0")/lib.sh"

DRY=0
YES=0
args=()
for a in "$@"; do
  case "$a" in
    --dry-run) DRY=1 ;;
    --yes|-y) YES=1 ;;
    -h|--help) sed -n '2,16p' "$0"; exit 0 ;;
    -*) die "unknown option: $a" ;;
    *) args+=("$a") ;;
  esac
done
[ "${#args[@]}" -eq 3 ] || die "usage: $0 [--dry-run] [--yes] <origin.pem> <origin-key.pem> <run.sh>"
CERT=${args[0]}
KEY=${args[1]}
RUNSH=${args[2]}
CA="$REPO_ROOT/deploy/cloudflare/origin-pull-ca.pem"
EXAMPLE="$REPO_ROOT/deploy/run.sh.example"
PWFILE=/root/.dondeturno-db-password
TOTAL=10
N=0

step() { N=$((N + 1)); printf '\n==> [%d/%d] %s\n' "$N" "$TOTAL" "$*"; }

# remote <<'EOF' ... EOF : run a bash script on the server.
remote() {
  local script
  script=$(cat)
  if [ "$DRY" = 1 ]; then
    printf "    \$ ssh %s bash -se <<'EOF'\n" "$HOST"
    printf '%s\n' "$script" | sed 's/^/    /'
    printf '    EOF\n'
  else
    printf '%s\n' "$script" | ssh "$HOST" 'bash -se'
  fi
}

# put <local> <remote path> <mode> <owner>: atomic upload via a temp file.
put() {
  local src=$1 dst=$2 mode=$3 owner=$4 label=${5:-$1}
  # Remote paths are fixed by this script and contain no spaces.
  local cmd="set -e; umask 077; cat > $dst.tmp; chown $owner $dst.tmp; chmod $mode $dst.tmp; mv -f $dst.tmp $dst"
  if [ "$DRY" = 1 ]; then
    printf '    $ ssh %s "%s" < %s\n' "$HOST" "$cmd" "$label"
  else
    ssh "$HOST" "$cmd" < "$src"
    printf '    %s -> %s (%s %s)\n' "$label" "$dst" "$mode" "$owner"
  fi
}

# ---------------------------------------------------------------------------
step "Local checks"
for f in "$CERT" "$KEY" "$RUNSH" "$CA" "$EXAMPLE" \
         "$REPO_ROOT/deploy/dondeturno.service" \
         "$REPO_ROOT/deploy/dondeturno-backup.service" \
         "$REPO_ROOT/deploy/dondeturno-backup.timer"; do
  [ -f "$f" ] || die "missing file: $f"
done
grep -q 'BEGIN CERTIFICATE' "$CERT" || die "$CERT is not a PEM certificate"
grep -q 'PRIVATE KEY' "$KEY" || die "$KEY is not a PEM private key"
grep -q 'BEGIN CERTIFICATE' "$CA" || die "$CA is not a PEM certificate"
if command -v openssl >/dev/null; then
  cert_pub=$(openssl x509 -in "$CERT" -noout -pubkey 2>/dev/null | openssl sha256)
  key_pub=$(openssl pkey -in "$KEY" -pubout 2>/dev/null | openssl sha256)
  [ "$cert_pub" = "$key_pub" ] || die "$KEY does not match $CERT"
  printf '    certificate: %s, expires %s\n' \
    "$(openssl x509 -in "$CERT" -noout -subject | sed 's/^subject= *//')" \
    "$(openssl x509 -in "$CERT" -noout -enddate | sed 's/^notAfter=//')"
  openssl x509 -in "$CERT" -noout -checkend 0 >/dev/null || die "$CERT has expired"
else
  printf '    openssl not found: skipping certificate/key match check\n'
fi
sh -n "$RUNSH" || die "$RUNSH has shell syntax errors"
head -1 "$RUNSH" | grep -q '^#!/bin/sh' || die "$RUNSH must start with #!/bin/sh"
left=$(grep -v '^[[:space:]]*#' "$RUNSH" | grep -oE '<[^<> ]+>' | grep -vx '<db-password>' | sort -u || true)
[ -z "$left" ] || die "$RUNSH still has placeholders: $(echo $left)"
for v in $(grep -oE '^export DT_[A-Z0-9_]+' "$EXAMPLE" | sed 's/^export //'); do
  grep -qE "^[[:space:]]*(export[[:space:]]+)?$v=" "$RUNSH" || die "$RUNSH does not set $v"
done
grep -q 'exec /srv/dondeturno/dondeturno "\$@"' "$RUNSH" || die "$RUNSH must end with: exec /srv/dondeturno/dondeturno \"\$@\""
NEED_PW=0
grep -v '^[[:space:]]*#' "$RUNSH" | grep -q '<db-password>' && NEED_PW=1
printf '    files OK; run.sh %s\n' "$([ "$NEED_PW" = 1 ] && echo 'will get the generated DB password' || echo 'has its own DB password')"

if [ "$DRY" = 0 ] && [ "$YES" = 0 ]; then
  printf '\nThis changes the server %s (user, dirs, database, firewall, files, systemd). Continue? [y/N] ' "$HOST"
  read -r ans
  [ "$ans" = y ] || [ "$ans" = Y ] || die "aborted"
fi

# ---------------------------------------------------------------------------
step "Server pre-checks (port 443 free, mariadb-dump, curl, MariaDB socket)"
remote <<'EOF'
set -eu
fail=0
for c in mariadb mariadb-dump curl ufw systemctl runuser ss; do
  if command -v "$c" >/dev/null; then echo "    ok: $c"; else echo "    MISSING: $c"; fail=1; fi
done
if [ -S /run/mysqld/mysqld.sock ]; then echo "    ok: /run/mysqld/mysqld.sock"; else echo "    MISSING: /run/mysqld/mysqld.sock"; fail=1; fi
l=$(ss -Hltnp 'sport = :443' || true)
if [ -z "$l" ]; then echo "    ok: port 443 free"
elif printf '%s' "$l" | grep -q '"dondeturno"'; then echo "    ok: port 443 held by dondeturno (re-run)"
else echo "    PORT 443 IN USE: $l"; fail=1; fi
[ "$fail" = 0 ] || { echo "    pre-checks failed; nothing changed"; exit 1; }
EOF

# ---------------------------------------------------------------------------
step "System user dondeturno"
remote <<'EOF'
set -eu
if id dondeturno >/dev/null 2>&1; then echo "    user dondeturno exists"
else useradd --system --home-dir /srv/dondeturno --no-create-home --shell /usr/sbin/nologin dondeturno; echo "    created user dondeturno"; fi
EOF

# ---------------------------------------------------------------------------
step "Directories /srv/dondeturno{,/tls,/backups} (700, owner dondeturno)"
remote <<'EOF'
set -eu
install -d -m 700 -o dondeturno -g dondeturno /srv/dondeturno /srv/dondeturno/tls /srv/dondeturno/backups
ls -ld /srv/dondeturno /srv/dondeturno/tls /srv/dondeturno/backups | sed 's/^/    /'
EOF

# ---------------------------------------------------------------------------
step "MariaDB database + user dondeturno (password generated only if the user is absent)"
remote <<'EOF'
set -eu
n=$(mariadb -N -B -e "SELECT COUNT(*) FROM mysql.user WHERE User='dondeturno' AND Host='localhost'")
if [ "$n" = 0 ]; then
  pw=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' | cut -c1-40)
  ( umask 077; printf '%s\n' "$pw" > /root/.dondeturno-db-password )
  printf "CREATE USER 'dondeturno'@'localhost' IDENTIFIED BY '%s';\n" "$pw" | mariadb
  echo "    created dondeturno@localhost; password saved on the server in /root/.dondeturno-db-password (root only)"
else
  echo "    dondeturno@localhost exists; password unchanged"
fi
mariadb -e "CREATE DATABASE IF NOT EXISTS dondeturno CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_520_ci; GRANT ALL PRIVILEGES ON dondeturno.* TO 'dondeturno'@'localhost';"
echo "    database dondeturno ready; grants: ALL on dondeturno.*"
EOF

# ---------------------------------------------------------------------------
step "Firewall: ufw allow 443/tcp"
remote <<'EOF'
set -eu
ufw allow 443/tcp | sed 's/^/    /'
EOF

# ---------------------------------------------------------------------------
step "TLS files -> /srv/dondeturno/tls (600, owner dondeturno)"
put "$CERT" "$APP_DIR/tls/origin.pem"            600 dondeturno:dondeturno
put "$KEY"  "$APP_DIR/tls/origin-key.pem"        600 dondeturno:dondeturno
put "$CA"   "$APP_DIR/tls/cf-origin-pull-ca.pem" 600 dondeturno:dondeturno

# ---------------------------------------------------------------------------
step "run.sh -> /srv/dondeturno/run.sh (700, owner dondeturno)"
if [ "$NEED_PW" = 1 ]; then
  if [ "$DRY" = 1 ]; then
    printf '    $ ssh %s cat %s    # then <db-password> in %s is replaced with it locally\n' "$HOST" "$PWFILE" "$RUNSH"
    put "$RUNSH" "$APP_DIR/run.sh" 700 dondeturno:dondeturno "$RUNSH (with password)"
  else
    pw=$(ssh "$HOST" "cat $PWFILE 2>/dev/null || true" | tr -d '\r\n')
    [ -n "$pw" ] || die "$RUNSH leaves <db-password>, but $PWFILE is missing on the server (the DB user was created earlier). Put the password into $RUNSH."
    printf '%s' "$pw" | grep -qE '^[A-Za-z0-9]+$' || die "unexpected characters in $PWFILE; put the password into $RUNSH by hand"
    tmp=$(mktemp)
    trap 'rm -f "$tmp"' EXIT
    chmod 600 "$tmp"
    sed "s/<db-password>/$pw/g" "$RUNSH" > "$tmp"
    put "$tmp" "$APP_DIR/run.sh" 700 dondeturno:dondeturno "$RUNSH (with password)"
  fi
else
  put "$RUNSH" "$APP_DIR/run.sh" 700 dondeturno:dondeturno
fi

# ---------------------------------------------------------------------------
step "systemd units -> /etc/systemd/system, daemon-reload, enable"
for u in dondeturno.service dondeturno-backup.service dondeturno-backup.timer; do
  put "$REPO_ROOT/deploy/$u" "/etc/systemd/system/$u" 644 root:root "deploy/$u"
done
remote <<'EOF'
set -eu
systemctl daemon-reload
systemctl enable dondeturno.service dondeturno-backup.timer 2>&1 | sed 's/^/    /'
echo "    enabled: dondeturno.service, dondeturno-backup.timer"
EOF

# ---------------------------------------------------------------------------
step "Start (only if the binary is deployed)"
remote <<'EOF'
set -eu
if [ -x /srv/dondeturno/dondeturno ]; then
  systemctl restart dondeturno.service
  systemctl start dondeturno-backup.timer
  i=0
  until curl -sf -m 2 http://127.0.0.1:8081/readyz >/dev/null; do
    i=$((i + 1))
    if [ "$i" -ge 30 ]; then
      echo "    dondeturno restarted but /readyz is not OK after 30 s:"
      journalctl -u dondeturno -n 30 --no-pager | sed 's/^/    /'
      exit 1
    fi
    sleep 1
  done
  echo "    dondeturno running, /readyz OK; backup timer started"
else
  echo "    no binary yet: not started. Run scripts/deploy.sh (it starts the service and the backup timer)."
fi
EOF

printf '\n%s\n' "$([ "$DRY" = 1 ] && echo 'Dry run: nothing was run.' || echo 'Server setup done.')"
