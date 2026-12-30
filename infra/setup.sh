#!/usr/bin/env bash
# Prepares a new Ubuntu server: Docker, the settings and the daily backup. Running it again is
# safe, and never changes settings that are there.
#
#   ./infra/setup.sh https://folio-example.duckdns.org you@example.com
. "$(dirname "$(readlink -f "$0")")/common.sh"

if ! command -v docker >/dev/null; then
  echo 'Installing Docker'
  # From docs.docker.com/engine/install/ubuntu
  sudo install -m 0755 -d /etc/apt/keyrings
  sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  sudo chmod a+r /etc/apt/keyrings/docker.asc
  # shellcheck source=/dev/null
  release=$(. /etc/os-release && echo "$VERSION_CODENAME")
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc]" \
    "https://download.docker.com/linux/ubuntu $release stable" |
    sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
  sudo apt-get update -q
  sudo apt-get install -y -q docker-ce docker-ce-cli containerd.io \
    docker-buildx-plugin docker-compose-plugin
  sudo usermod -aG docker "$USER"
fi

if [ ! -e "$SETTINGS" ]; then
  address=${1:-} email=${2:-}
  [[ $address =~ ^https://[a-z0-9.-]+$ && $email == *@* ]] ||
    fail 'Give the address and your email: ./infra/setup.sh https://folio-example.duckdns.org you@example.com'
  echo "Writing $SETTINGS"
  key=$(mktemp)
  openssl ecparam -name prime256v1 -genkey -noout -outform DER -out "$key"
  # Push services want the bare numbers of the key: 32 bytes from the 8th on, and the last 65.
  for_push() { base64 -w0 | tr '+/' '-_' | tr -d '='; }
  sed \
    -e "s|^APP_ORIGIN=.*|APP_ORIGIN=$address|" \
    -e "s|^VAPID_SUBJECT=.*|VAPID_SUBJECT=mailto:$email|" \
    -e "s|^VAPID_PRIVATE_KEY=.*|VAPID_PRIVATE_KEY=$(tail -c +8 "$key" | head -c 32 | for_push)|" \
    -e "s|^VAPID_PUBLIC_KEY=.*|VAPID_PUBLIC_KEY=$(tail -c 65 "$key" | for_push)|" \
    -e "s|^AUTH_SECRET=.*|AUTH_SECRET=$(openssl rand -hex 32)|" \
    -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(openssl rand -hex 24)|" \
    -e "s|^S3_SECRET_KEY=.*|S3_SECRET_KEY=$(openssl rand -hex 24)|" \
    "$INFRA/.env.example" >"$SETTINGS"
  rm "$key"
fi

echo 'Planning a backup for every night at 03:00 in India'
mkdir -p "$BACKUPS"
sudo tee /etc/systemd/system/folio-backup.service >/dev/null <<UNIT
[Unit]
Description=Back up Folio
Requires=docker.service
After=docker.service network-online.target

[Service]
Type=oneshot
User=$USER
ExecStart=$INFRA/backup.sh
UNIT
sudo tee /etc/systemd/system/folio-backup.timer >/dev/null <<'UNIT'
[Unit]
Description=Back up Folio every night

[Timer]
OnCalendar=*-*-* 21:30:00 UTC
# Makes up for a night when the server was off.
Persistent=true

[Install]
WantedBy=timers.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable --now folio-backup.timer

echo "Done. Add the sign-in ids to $SETTINGS, then log out and in again before the first deploy."
