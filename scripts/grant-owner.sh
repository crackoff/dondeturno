#!/usr/bin/env bash
# Make a phone number the platform owner, on the production server.
#
#   scripts/grant-owner.sh <country> <phone>
#   e.g. scripts/grant-owner.sh UY 099123456
#
# Runs "/srv/dondeturno/run.sh grant-owner <country> <phone>" as user dondeturno.
set -euo pipefail
source "$(dirname "$0")/lib.sh"

[ "${1:-}" = -h ] || [ "${1:-}" = --help ] && { sed -n '2,7p' "$0"; exit 0; }
[ $# -eq 2 ] || die "usage: $0 <country> <phone>"
re_country='^[A-Za-z0-9+]{1,4}$'
re_phone='^[0-9+ ()-]{4,24}$'
[[ "$1" =~ $re_country ]] || die "bad country: $1"
[[ "$2" =~ $re_phone ]] || die "bad phone: $2"

exec ssh "$HOST" "runuser -u dondeturno -- $APP_DIR/run.sh grant-owner $(shq "$1") $(shq "$2")"
