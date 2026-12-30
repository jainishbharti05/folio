# Shared by the scripts in this folder.
# shellcheck shell=bash
set -euo pipefail
umask 077

INFRA=$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")
SETTINGS=$INFRA/.env
# Used by the scripts. Next to the repository, so that nothing done with git can touch it.
# shellcheck disable=SC2034
BACKUPS=$(dirname "$(dirname "$INFRA")")/folio-backups

compose() {
  docker compose --file "$INFRA/compose.yaml" "$@"
}

fail() {
  echo "$1" >&2
  exit 1
}

# Prints nothing if the setting is missing or empty.
setting() {
  sed -n "s/^$1=//p" "$SETTINGS" | tail -1
}

# Keeps a deploy, a backup and a restore from running at the same time. Waits for up to 15 minutes.
take_turn() {
  exec 9>"$INFRA/.lock"
  flock --wait 900 9 || fail 'Another deploy, backup or restore is still running.'
}

# rclone, with $1 as its /files. It runs as this user, who then owns what it writes.
copy_files() {
  local folder=$1
  shift
  compose run --rm -T --user "$(id -u):$(id -g)" --volume "$folder:/files" files --quiet "$@"
}
