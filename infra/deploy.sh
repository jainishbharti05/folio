#!/usr/bin/env bash
# Puts a commit of main online. If it doesn't start, the version before comes back.
#
#   ./infra/deploy.sh <full commit id>
#
# GitHub calls it over SSH with a key that may do nothing else, and then sends the commit id as
# the command, so anything but a commit of main is refused.
. "$(dirname "$(readlink -f "$0")")/common.sh"

start() {
  git -C "$REPOSITORY" checkout --quiet --detach "$1"
  sed -i "s/^FOLIO_VERSION=.*/FOLIO_VERSION=$1/" "$SETTINGS"
  compose pull --quiet server web && compose up --detach --remove-orphans --wait --wait-timeout 240
}

warn_about_old_backups() {
  [ -z "$(find "$BACKUPS" -name 'folio-*.tar' -mtime -2)" ] || return 0
  # GitHub shows a line like this as a warning on the run.
  echo '::warning::There is no backup from the last two days. On the server, run: systemctl status folio-backup'
}

# In a function, because bash reads a script while it runs, and the checkout replaces this file.
main() {
  version=${1:-${SSH_ORIGINAL_COMMAND:-}}
  [[ $version =~ ^[0-9a-f]{40}$ ]] || fail 'Give the full id of a commit.'
  [ -e "$SETTINGS" ] || fail 'Run setup.sh first.'
  REPOSITORY=$(dirname "$INFRA")
  take_turn

  git -C "$REPOSITORY" fetch --quiet origin main
  git -C "$REPOSITORY" merge-base --is-ancestor "$version" FETCH_HEAD ||
    fail "$version is not a commit of main."

  previous=$(setting FOLIO_VERSION)
  if [ -n "$previous" ]; then
    warn_about_old_backups
    # Migrations are about to change the database. Images stay as they are.
    compose exec -T postgres pg_dump -U folio -Fc folio >"$BACKUPS/before-${version:0:12}.dump"
    find "$BACKUPS" -name 'before-*.dump' -mtime +6 -delete
  fi

  if start "$version"; then
    # Images of the last week stay, to go back without a download.
    docker image prune --all --force --filter label=app=folio --filter until=168h >/dev/null
    echo "Folio $version is online."
    return
  fi

  compose logs --tail 40 migrate server worker web >&2 || true
  [ -n "$previous" ] || fail "Folio $version didn't start."
  echo "Folio $version didn't start. Going back to $previous." >&2
  start "$previous" || fail "Folio $previous didn't start again either."
  fail "Folio $previous is online again."
}

main "$@"
exit
