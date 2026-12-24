#!/bin/bash
# GitHub-hosted macOS runner only. Never run npm or the built app with these secrets.
set -euo pipefail
umask 077
app=.build/orbit.app
work=$(mktemp -d "$RUNNER_TEMP/orbit-sign.XXXXXXXX")
keychain="$work/signing.keychain-db"
cleanup() {
  security delete-keychain "$keychain" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT
password=$(openssl rand -hex 32)
security create-keychain -p "$password" "$keychain"
security set-keychain-settings -lut 3600 "$keychain"
security unlock-keychain -p "$password" "$keychain"
printf %s "$APPLE_CERTIFICATE" | base64 -D > "$work/signing.p12"
security import "$work/signing.p12" -k "$keychain" -P "$APPLE_CERTIFICATE_PASSWORD" -T /usr/bin/codesign >/dev/null
rm "$work/signing.p12"
unset APPLE_CERTIFICATE APPLE_CERTIFICATE_PASSWORD
security set-key-partition-list -S apple-tool:,apple: -s -k "$password" "$keychain" >/dev/null
security list-keychains -d user -s "$keychain" "$HOME/Library/Keychains/login.keychain-db"
identity=$(security find-identity -v -p codesigning "$keychain" | awk -F '"' '/"Developer ID Application: / {print $2}')
[[ -n "$identity" && "$identity" == "$APPLE_SIGNING_IDENTITY" && "$identity" == *"($APPLE_TEAM_ID)" ]] || {
  echo 'Developer ID identity or team mismatch' >&2
  exit 1
}
sign() {
  codesign --force --options runtime --timestamp --keychain "$keychain" --sign "$identity" "$1"
  codesign --verify --strict "$1"
}

# Sign the native Pi helpers before sealing the offline host. Preserve Node's
# upstream Developer ID signature and its JIT entitlements.
host="$app/Contents/Resources/host.tgz"
mkdir "$work/host"
tar -xzf "$host" -C "$work/host"
modules="$work/host/node_modules"
codesign --verify --strict "$modules/.bin/node"
for file in "$modules"/@earendil-works/pi-env/bin/pi-env-darwin-*/pi-env \
            "$modules"/@earendil-works/pi-tui/native/darwin/prebuilds/*/*.node; do
  sign "$file"
done
COPYFILE_DISABLE=1 tar -czf "$host" -C "$work/host" .
sign "$app"
ditto -c -k --keepParent "$app" "$work/submission.zip"
auth=(--apple-id "$APPLE_ID" --team-id "$APPLE_TEAM_ID" --password "$APPLE_PASSWORD")
notarize() {
  xcrun notarytool submit "$1" "${auth[@]}" --wait --timeout 30m --output-format json > "$work/result.json"
  status=$(plutil -extract status raw "$work/result.json")
  echo "Apple notarization ($2): $status"
  if [[ "$status" != Accepted ]]; then
    id=$(plutil -extract id raw "$work/result.json")
    xcrun notarytool log "$id" "${auth[@]}" | jq '.issues[]? | {path, message, architecture}'
    exit 1
  fi
  xcrun stapler staple "$2"
  xcrun stapler validate "$2"
}
# Keep the ticket on the app even after it is copied out of the disk image.
notarize "$work/submission.zip" "$app"
dmg=${1:?Expected output DMG}
bash mac/create-dmg.sh "$app" "$dmg"
codesign --force --timestamp --keychain "$keychain" --sign "$identity" "$dmg"
notarize "$dmg" "$dmg"
