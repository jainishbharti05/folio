#!/usr/bin/env bash
# Saves the database and all images as one file in ~/folio-backups, where files of the last seven
# days stay. With BACKUP_UPLOAD_URL set, a copy goes to a place outside this server.
. "$(dirname "$(readlink -f "$0")")/common.sh"
take_turn

name=folio-$(date -u +%Y-%m-%dT%H-%M-%SZ).tar
mkdir -p "$BACKUPS"
work=$(mktemp -d "$BACKUPS/.unfinished-XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir "$work/files"

# The database first: an image that is added in between is then one too many, not one too few.
compose exec -T postgres pg_dump -U folio -Fc folio >"$work/database.dump"
copy_files "$work/files" copy store:folio /files
tar -cf "$work/$name" -C "$work" database.dump files
mv "$work/$name" "$BACKUPS/$name"
find "$BACKUPS" -name 'folio-*.tar' -mtime +6 -delete
echo "Saved $BACKUPS/$name ($(du -h "$BACKUPS/$name" | cut -f1))"

upload=$(setting BACKUP_UPLOAD_URL)
if [ -n "$upload" ]; then
  # Through standard input, because every user of a server can read the arguments of a command.
  printf 'url = "%s/%s"\n' "${upload%/}" "$name" |
    curl --fail --silent --show-error --retry 3 --upload-file "$BACKUPS/$name" --config -
  echo 'Copied it to the bucket.'
fi
