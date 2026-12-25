#!/usr/bin/env bash
# Hosts Mini Me and his connected apps on your server, privately. Safe to run again: it updates the server and keeps your backups and code.
# It adds one container (mini-me-server) and one private Tailscale address on port 8445. Nothing else is changed.
set -euo pipefail
cd "$(dirname "$0")"
PORT=8445
[ "$(id -u)" = 0 ] || { echo "Please run this with sudo."; exit 1; }
for c in docker tailscale curl openssl; do command -v "$c" >/dev/null || { echo "$c isn't installed, so I stopped. Nothing was changed."; exit 1; }; done
HOST=$(tailscale status --json | grep -m1 '"DNSName"' | sed 's/.*: "\(.*\)\.".*/\1/')
[ -n "$HOST" ] || { echo "Tailscale isn't connected, so I stopped. Nothing was changed."; exit 1; }
if tailscale serve status 2>/dev/null | grep -q ":$PORT" && ! tailscale serve status | grep -A2 ":$PORT" | grep -q "127.0.0.1:8130"; then
  echo "Port $PORT is already used by something else, so I stopped. Nothing was changed."; exit 1; fi
CODE=""
if [ ! -f .env ]; then
  if ss -ltn | grep -q ":8130 "; then echo "Port 8130 is already used by something else, so I stopped. Nothing was changed."; exit 1; fi
  CODE=$(openssl rand -hex 32)
  # The app turns the code into two parts: one signs in, the other locks your backups. Only a fingerprint of the sign-in part is kept here.
  AUTH=$(printf 'mini-me-auth:%s' "$CODE" | openssl dgst -sha256 | sed 's/.*= *//')
  HASH=$(printf '%s' "$AUTH" | openssl dgst -sha256 | sed 's/.*= *//')
  (umask 077; echo "AUTH_HASH=$HASH" > .env)
fi
sed -i '/^PUBLIC_URL=/d' .env; echo "PUBLIC_URL=https://$HOST:$PORT" >> .env
if ! docker compose up -d --build; then [ -n "$CODE" ] && rm -f .env; echo "The server didn't start. See the message above."; exit 1; fi
for i in $(seq 1 90); do curl -fsS http://127.0.0.1:8130/ready >/dev/null 2>&1 && ok=1 && break; sleep 1; done
if [ -z "${ok:-}" ]; then [ -n "$CODE" ] && rm -f .env; echo "The server didn't finish starting. Run: sudo docker logs mini-me-server"; exit 1; fi
tailscale serve --bg --https=$PORT http://127.0.0.1:8130 >/dev/null
echo; echo "Mini Me's server is running."
echo; echo "Open:     https://$HOST:$PORT"
if [ -n "$CODE" ]; then
  echo "Code:     $CODE"
  echo; echo "To bring your saved data over, put both into the Mini Me you use now: Settings, Backup, Connect your server. Then press Move to my server."
  echo "Save the code in your password manager. It's shown once, and backups can't be opened without it."
else echo "Your code is the same as before."; fi
