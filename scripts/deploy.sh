#!/usr/bin/env bash
# Deploy a DondeTurno binary built by GitHub Actions (workflow ci.yml) to the server.
#
#   scripts/deploy.sh                    latest successful ci.yml run on main
#   scripts/deploy.sh --run <id>         a specific run (must have succeeded)
#   scripts/deploy.sh --branch <name>    latest successful run on another branch
#   scripts/deploy.sh --repo owner/name  GitHub repository (default: gh's choice from the git remote; or DT_GH_REPO)
#
# 1. find the CI run with gh and download its dondeturno-linux-amd64 artifact
# 2. scp to /srv/dondeturno/dondeturno.new
# 3. keep the current binary as dondeturno.prev, atomic rename, restart
# 4. wait for /readyz; if it fails, put dondeturno.prev back and restart
#
# Builds nothing locally. Needs gh (logged in) and scripts/server-setup.sh done once.
# SSH host: dondeturno (override with DT_SSH_HOST).
set -euo pipefail
source "$(dirname "$0")/lib.sh"

ARTIFACT=dondeturno-linux-amd64
WORKFLOW=ci.yml
run_id=
branch=main
repo=${DT_GH_REPO:-}
while [ $# -gt 0 ]; do
  case "$1" in
    --run) shift; run_id=${1:?--run needs a run id} ;;
    --branch) shift; branch=${1:?--branch needs a name} ;;
    --repo) shift; repo=${1:?--repo needs owner/name} ;;
    -h|--help) sed -n '2,15p' "$0"; exit 0 ;;
    *) die "unknown option: $1" ;;
  esac
  shift
done
[ -z "$run_id" ] || [[ "$run_id" =~ ^[0-9]+$ ]] || die "--run needs a numeric run id"

cd "$REPO_ROOT"
command -v gh >/dev/null || die "gh not found"
gh_repo=()
[ -z "$repo" ] || gh_repo=(-R "$repo")

say "Finding the CI run"
if [ -z "$run_id" ]; then
  run_id=$(gh run list "${gh_repo[@]+"${gh_repo[@]}"}" --workflow "$WORKFLOW" --branch "$branch" --status success \
    --limit 1 --json databaseId -q '.[0].databaseId // empty')
  [ -n "$run_id" ] || die "no successful $WORKFLOW run on branch $branch"
fi
info=$(gh run view "$run_id" "${gh_repo[@]+"${gh_repo[@]}"}" --json conclusion,headSha,headBranch,displayTitle,createdAt \
  -q '[.conclusion, .headSha, .headBranch, .createdAt, .displayTitle] | join("\t")')
IFS=$'\t' read -r conclusion run_sha run_branch run_date run_title <<< "$info"
[ "$conclusion" = success ] || die "run $run_id did not succeed (conclusion: ${conclusion:-none})"
printf '    run %s  %s  %s\n    %s\n' "$run_id" "$run_branch" "$run_date" "$run_title"

say "Downloading $ARTIFACT"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
gh run download "$run_id" "${gh_repo[@]+"${gh_repo[@]}"}" -n "$ARTIFACT" -D "$tmp"
[ -f "$tmp/dondeturno" ] || die "artifact has no dondeturno binary"
[ -f "$tmp/COMMIT" ] || die "artifact has no COMMIT file"
sha=$(tr -d '[:space:]' < "$tmp/COMMIT")
[ "$sha" = "$run_sha" ] || die "COMMIT in the artifact ($sha) differs from the run's commit ($run_sha)"
head -c 4 "$tmp/dondeturno" | od -An -c | grep -q 'E   L   F' || die "downloaded file is not an ELF binary"
printf '    commit %s  (%s)\n' "$sha" "$(ls -lh "$tmp/dondeturno" | awk '{print $5}')"

say "Checking the server"
ssh "$HOST" "test -f $APP_DIR/run.sh && test -f /etc/systemd/system/dondeturno.service" \
  || die "server not set up: run scripts/server-setup.sh first"

say "Uploading"
scp -q "$tmp/dondeturno" "$HOST:$APP_DIR/dondeturno.new"

say "Swapping and restarting"
ssh "$HOST" 'bash -s' <<EOF
set -eu
$remote_wait_ready
cd $APP_DIR
chown dondeturno:dondeturno dondeturno.new
chmod 755 dondeturno.new
if [ -f dondeturno ]; then ln -f dondeturno dondeturno.prev; fi
mv -f dondeturno.new dondeturno
systemctl restart dondeturno
if wait_ready; then
  systemctl is-active --quiet dondeturno-backup.timer || systemctl start dondeturno-backup.timer
  echo "    /readyz OK: deployed $sha"
  exit 0
fi
echo "    /readyz failed after $READY_WAIT s. Last log lines:"
journalctl -u dondeturno -n 40 --no-pager | sed 's/^/    /'
if [ ! -f dondeturno.prev ]; then
  echo "    no dondeturno.prev to roll back to (first deploy)"
  exit 1
fi
echo "    rolling back to dondeturno.prev (failed binary kept as dondeturno.failed)"
ln -f dondeturno dondeturno.failed
ln -f dondeturno.prev dondeturno.rb
mv -f dondeturno.rb dondeturno
systemctl restart dondeturno
if wait_ready; then echo "    rolled back: previous version running, /readyz OK"
else echo "    rolled back, but /readyz still fails: check scripts/logs.sh"; fi
exit 1
EOF
