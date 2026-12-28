#!/bin/bash
# Builds the frontend and serves it to devices on the same Wi-Fi network.
# It listens on this Mac's current private IPv4 address only, so joining a
# different network doesn't carry the server along. Only run it at home.
set -euo pipefail
cd "$(dirname "$0")/../frontend"

port="${PHONE_PORT:-3002}"
interface="$(route -n get default | awk '/interface:/ {print $2}')"
address="$(ipconfig getifaddr "$interface" || true)"

case "$address" in
  10.*|192.168.*|172.1[6-9].*|172.2[0-9].*|172.3[01].*) ;;
  *) echo "No private network address found. Connect to your home Wi-Fi first."; exit 1 ;;
esac

if ! curl -fs http://127.0.0.1:8000/health >/dev/null; then
  echo "The backend isn't answering. Run 'make backend' in another terminal first."
  exit 1
fi

export NEXT_PUBLIC_PHONE_MODE=1
npm run build
echo
echo "iPhone address: $(scutil --get LocalHostName).local:$port"
echo "Leave this running while you use the app. Press Control-C to stop."
exec npx next start --hostname "$address" --port "$port"
