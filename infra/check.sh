#!/usr/bin/env bash
# Starts the production setup on this computer with new secrets, backs it up, deletes data,
# restores it, and removes everything again. CI runs it. Never run it on the real server.
#
# Needs the two images with the tag "check":
#   for part in server web; do
#     docker build -f infra/Dockerfile --target $part -t ghcr.io/jainishbharti05/folio-$part:check .
#   done
. "$(dirname "$(readlink -f "$0")")/common.sh"

[ ! -e "$SETTINGS" ] || fail "There are settings in $SETTINGS already, so this may be a real server."
mkdir -p "$BACKUPS"
[ -z "$(ls -A "$BACKUPS")" ] || fail "There are backups in $BACKUPS already."

# For compose.yaml. The usual ports may be taken.
export HTTP_PORT=18080 HTTPS_PORT=18443

clean_up() {
  [ $? -eq 0 ] || compose logs --tail 60 || true
  compose --profile tools down --volumes --timeout 5 || true
  rm -rf "$SETTINGS" "$INFRA/.lock" "$BACKUPS"
}
trap clean_up EXIT

sql() { compose exec -T postgres psql -U folio -d folio -qtAc "$1"; }
# Caddy signs the certificate for localhost itself, so nobody else knows it.
ask() {
  curl --insecure --silent --show-error --connect-to "localhost:80:localhost:$HTTP_PORT" \
    --connect-to "localhost:443:localhost:$HTTPS_PORT" "$@"
}
expect() {
  [ "$2" = "$3" ] || fail "$1: expected \"$3\" and got \"$2\"."
  echo "ok: $1"
}

sed -e 's|^FOLIO_VERSION=.*|FOLIO_VERSION=check|' \
  -e 's|^APP_ORIGIN=.*|APP_ORIGIN=https://localhost|' \
  -e "s/^\(AUTH_SECRET\|POSTGRES_PASSWORD\|S3_SECRET_KEY\)=.*/\1=$(openssl rand -hex 24)/" \
  "$INFRA/.env.example" >"$SETTINGS"
compose up --detach --wait --wait-timeout 180

expect 'HTTP leads to HTTPS' \
  "$(ask -o /dev/null -w '%{http_code} %{redirect_url}' http://localhost/)" '308 https://localhost/'
expect 'the server answers' "$(ask https://localhost/api/health)" '{"ok":true}'
expect 'a page of the app opens' "$(ask https://localhost/tasks | grep -c '<div id="root">')" 1
asset=$(ask https://localhost/ | grep -o '/assets/[^"]*\.js' | head -1)
expect 'a file of the app is kept by browsers' \
  "$(ask -I "https://localhost$asset" | tr -d '\r' | sed -n 's/^cache-control: //pI')" \
  'public, max-age=31536000, immutable'
expect 'a file that is gone is not kept' \
  "$(ask -o /dev/null -w '%{http_code} %header{cache-control}' https://localhost/assets/gone.js)" '404 '
expect 'a socket reaches the server' \
  "$(ask -o /dev/null -w '%{http_code}' --http1.1 --max-time 5 -H 'Connection: Upgrade' \
    -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' -H 'Origin: https://localhost' \
    -H "Sec-WebSocket-Key: $(openssl rand -base64 16)" https://localhost/api/sync)" 401
expect 'the worker runs' "$(compose ps --format '{{.State}}' worker)" running

sql "create table backup_check (word text); insert into backup_check values ('kept')"
files=$(mktemp -d)
echo picture >"$files/one"
copy_files "$files" copy /files store:folio/check
"$INFRA/backup.sh"

sql "update backup_check set word = 'lost'"
echo other >"$files/one"
copy_files "$files" copy /files store:folio/check
echo replace | "$INFRA/restore.sh" "$BACKUPS"/folio-*.tar
rm "$files/one"
copy_files "$files" copy store:folio/check /files
expect 'the database comes back' "$(sql 'select word from backup_check')" kept
expect 'the images come back' "$(cat "$files/one")" picture
expect 'the server answers after that' "$(ask https://localhost/api/health)" '{"ok":true}'
