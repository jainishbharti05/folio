#!/usr/bin/env bash
# Puts a backup in place of everything that is there now.
#
#   ./infra/restore.sh ~/folio-backups/folio-2027-01-31T21-30-00Z.tar
#
# A file named before-….dump has only the database, and leaves the images as they are.
. "$(dirname "$(readlink -f "$0")")/common.sh"

file=${1:-}
[ -f "$file" ] || fail 'Give the file of a backup.'
echo "This replaces all notes, tasks and accounts with those in $(basename "$file")."
read -r -p 'Type "replace" to go on: ' answer
[ "$answer" = replace ] || fail 'Nothing was changed.'
take_turn

mkdir -p "$BACKUPS"
work=$(mktemp -d "$BACKUPS/.unfinished-XXXXXX")
trap 'rm -rf "$work"' EXIT
case $file in
  *.tar) tar -xf "$file" -C "$work" ;;
  *) cp "$file" "$work/database.dump" ;;
esac

compose up --detach --wait postgres objects
# Finds out that a file is damaged before anything is deleted.
compose exec -T postgres pg_restore --list <"$work/database.dump" >/dev/null
compose stop web server worker
compose exec -T postgres dropdb -U folio --force folio
compose exec -T postgres createdb -U folio folio
compose exec -T postgres pg_restore -U folio -d folio --no-owner --exit-on-error <"$work/database.dump"
if [ -d "$work/files" ]; then copy_files "$work/files" sync /files store:folio; fi
compose up --detach --wait
echo 'Folio is online with the backup. Devices send what they have and the backup lacks.'
