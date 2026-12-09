# deploy/ — operator reference

Server files for DondeTurno on the server. The step-by-step setup guide is `docs/SETUP.md`; the design is `docs/ARCHITECTURE.md` §12–15.

## Files

| File | Installed as | Notes |
|---|---|---|
| `dondeturno.service` | `/etc/systemd/system/` | `run.sh serve` as user `dondeturno`, may bind 443 only, systemd sandbox, writes only to `/srv/dondeturno` |
| `dondeturno-backup.service` | `/etc/systemd/system/` | oneshot `run.sh backup` (mariadb-dump → gzip → `backups/` + R2) |
| `dondeturno-backup.timer` | `/etc/systemd/system/` | daily 06:30 UTC, `Persistent=true` |
| `run.sh.example` | `/srv/dondeturno/run.sh` (700, dondeturno) | settings and secrets; fill a copy outside the repo |
| `cloudflare/origin-pull-ca.pem` | `/srv/dondeturno/tls/cf-origin-pull-ca.pem` (600) | Cloudflare AOP CA, see `cloudflare/README.md` |

Origin certificate and key (from Cloudflare, never in the repo) go to `/srv/dondeturno/tls/origin.pem` and `origin-key.pem` (600).

## Scripts

All run on the Mac and use the SSH host `dondeturno` (override: `DT_SSH_HOST=…`).

| Script | Does |
|---|---|
| `scripts/server-setup.sh [--dry-run] [--yes] <origin.pem> <origin-key.pem> <run.sh>` | Idempotent setup: user, dirs, MariaDB DB + user, `ufw allow 443/tcp`, TLS files, `run.sh`, units, enable; starts only if the binary exists. Installs no packages |
| `scripts/deploy.sh [--run <id>] [--branch <name>] [--repo owner/name]` | Downloads the `dondeturno-linux-amd64` artifact of the latest successful `ci.yml` run on `main` (or the given run) with `gh`, prints its commit, uploads, keeps `dondeturno.prev`, swaps, restarts, waits for `/readyz`; rolls back automatically if it fails. Builds nothing locally |
| `scripts/rollback.sh` | Swaps `dondeturno` ↔ `dondeturno.prev`, restarts, checks `/readyz`. Run again to roll forward |
| `scripts/logs.sh [-f] [-n N] [--backup] [-- journalctl opts]` | journald logs of the app or the backup job |
| `scripts/tunnel.sh [--bg]` | Dev DB tunnel `127.0.0.1:3307` → server MariaDB; no-op if 3307 already listens |
| `scripts/grant-owner.sh <country> <phone>` | Runs `run.sh grant-owner <country> <phone>` on the server as `dondeturno` |

## Builds

GitHub Actions, `.github/workflows/ci.yml`, on every push and pull request:

| Job | Does | Artifact |
|---|---|---|
| `web` | node 22, install, `gen:api`, typecheck, lint, test, build | `web-dist` (`internal/web/dist`); `web-package-lock` while no lockfile is committed |
| `go` | embeds `web-dist`, checks `go generate ./db ./internal/api` is committed, `go vet`, `go test` on a `mariadb:10.11` service, linux/amd64 static build | `dondeturno-linux-amd64` (`dondeturno` + `COMMIT`) |

`scripts/deploy.sh` needs `gh` logged in; the repository comes from the git remote, `--repo`, or `DT_GH_REPO`. Artifacts expire after 90 days (GitHub default).

## MariaDB password

`server-setup.sh` creates `dondeturno@localhost` only if it does not exist, with a random password saved on the server in `/root/.dondeturno-db-password` (root only). If your `run.sh` copy keeps `<db-password>`, the script puts that password in. Any other `<…>` left in `run.sh` stops the script.

## Binaries on the server

```
/srv/dondeturno/dondeturno          running
/srv/dondeturno/dondeturno.prev     previous (rollback target)
/srv/dondeturno/dondeturno.failed   last binary that failed /readyz during deploy
```

## Health

`curl -sf 127.0.0.1:8081/readyz` on the server (local listener only). Deploy and rollback wait up to 30 s (`DT_READY_WAIT`).

## Manual equivalents

```bash
ssh dondeturno systemctl status dondeturno
ssh dondeturno systemctl list-timers dondeturno-backup.timer
ssh dondeturno systemctl start dondeturno-backup.service    # backup now
ssh dondeturno ls -l /srv/dondeturno/backups
```
