#!/usr/bin/env bash
# Hosts Mini Me and his connected apps on your server, privately. Safe to run again: it updates the server and keeps your backups and code.
# It adds one container (mini-me-server) and one private Tailscale address, on the first free port from 8445. Nothing else is changed.
set -euo pipefail
cd "$(dirname "$0")"
[ "$(id -u)" = 0 ] || { echo "Please run this with sudo."; exit 1; }
for c in docker tailscale curl openssl; do command -v "$c" >/dev/null || { echo "$c isn't installed, so I stopped. Nothing was changed."; exit 1; }; done
HOST=$(tailscale status --json | grep -m1 '"DNSName"' | sed 's/.*: "\(.*\)\.".*/\1/' || true)
[ -n "$HOST" ] || { echo "Tailscale isn't connected, so I stopped. Nothing was changed."; exit 1; }
SERVED=$(tailscale serve status 2>/dev/null || true)
LISTEN=$(ss -ltnH 2>/dev/null | awk '{print $4}' || true)
old() { [ -f .env ] && sed -n "s/^$1=//p" .env | tail -1 || true; }
# Is this port in use by anything, on this machine or through Tailscale?
used() { grep -qE ":$1( |/|\$)" <<<"$SERVED" || grep -qE ":$1\$" <<<"$LISTEN"; }
free() { local p; for p in $(seq "$1" "$2"); do used "$p" || { echo "$p"; return; }; done; }
LOCAL=$(old LOCAL_PORT); PORT=$(old PUBLIC_URL | sed 's/.*://')
# Keep the ports from last time, if there was one and the address really points at Mini Me.
if [ -z "$LOCAL" ] || [ -z "$(docker ps -q -f name=^mini-me-server$)" ]; then LOCAL=$(free 8130 8160); fi
if [ -z "$PORT" ] || { used "$PORT" && ! grep -A2 -E ":$PORT( |/|$)" <<<"$SERVED" | grep -qE "127.0.0.1:(813[0-9]|814[0-9]|815[0-9]|8160)$"; }; then PORT=$(free 8445 8475); fi
[ -n "$LOCAL" ] && [ -n "$PORT" ] || { echo "I couldn't find a free port, so I stopped. Nothing was changed."; exit 1; }
CODE=""
if [ ! -f .env ]; then
  CODE=$(openssl rand -hex 32)
  # The app turns the code into two parts: one signs in, the other locks your backups. Only a fingerprint of the sign-in part is kept here.
  AUTH=$(printf 'mini-me-auth:%s' "$CODE" | openssl dgst -sha256 | sed 's/.*= *//')
  HASH=$(printf '%s' "$AUTH" | openssl dgst -sha256 | sed 's/.*= *//')
  (umask 077; echo "AUTH_HASH=$HASH" > .env)
fi
sed -i '/^PUBLIC_URL=/d;/^LOCAL_PORT=/d' .env; printf 'PUBLIC_URL=https://%s:%s\nLOCAL_PORT=%s\n' "$HOST" "$PORT" "$LOCAL" >> .env
if ! docker compose up -d --build; then [ -n "$CODE" ] && rm -f .env; echo "The server didn't start. See the message above."; exit 1; fi
for i in $(seq 1 90); do curl -fsS http://127.0.0.1:$LOCAL/ready >/dev/null 2>&1 && ok=1 && break; sleep 1; done
if [ -z "${ok:-}" ]; then [ -n "$CODE" ] && rm -f .env; echo "The server didn't finish starting. Run: sudo docker logs mini-me-server"; exit 1; fi
if ! tailscale serve --bg --https=$PORT http://127.0.0.1:$LOCAL >/dev/null; then
  if [ -n "$CODE" ]; then
    echo "Code:     $CODE"
    echo "Save that code in your password manager now. It's only shown once."
  fi
  echo "Tailscale couldn't open the private address. See the message above, then run this again."; exit 1; fi
echo; echo "Mini Me's server is running."
echo; echo "Open:     https://$HOST:$PORT"
if [ -n "$CODE" ]; then
  echo "Code:     $CODE"
  echo; echo "To bring your saved data over, put both into the Mini Me you use now: Settings, Backup, Connect your server. Then press Move to my server."
  echo "Save the code in your password manager. It's shown once, and backups can't be opened without it."
else echo "Your code is the same as before."; fi
