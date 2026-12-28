#!/bin/bash
# Builds the iPhone app and installs it on the first available iPhone.
# With a free Apple ID the app stops opening after 7 days. Run this again then.
set -euo pipefail
cd "$(dirname "$0")/../ios"

if [ ! -f Local.xcconfig ]; then
  team="$(security find-certificate -c "Apple Development" -p | openssl x509 -noout -subject -nameopt multiline | awk -F' = ' '/organizationalUnitName/ {print $2}')"
  if [ -z "$team" ]; then
    echo "No signing certificate. In Xcode, open Settings > Accounts and add your Apple ID."
    exit 1
  fi
  {
    echo "DEVELOPMENT_TEAM = $team"
    echo "SERVER_HOST = $(scutil --get LocalHostName).local:${PHONE_PORT:-3002}"
  } > Local.xcconfig
fi

list="$(mktemp)"
trap 'rm -f "$list"' EXIT
xcrun devicectl list devices --json-output "$list" >/dev/null
device="$(/usr/bin/python3 - "$list" <<'PY'
import json, sys
for d in json.load(open(sys.argv[1]))["result"]["devices"]:
    hw = d.get("hardwareProperties", {})
    if hw.get("deviceType") == "iPhone" and hw.get("reality") == "physical":
        print(hw["udid"])
        break
PY
)"
if [ -z "$device" ]; then
  echo "No iPhone found. Unlock it and connect it with a cable."
  exit 1
fi

xcodebuild -project AequitasOS.xcodeproj -scheme AequitasOS -configuration Release \
  -destination "id=$device" -derivedDataPath build -allowProvisioningUpdates -quiet build
xcrun devicectl device install app --device "$device" build/Build/Products/Release-iphoneos/AequitasOS.app
