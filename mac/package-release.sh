#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
build=${1:?Expected GitHub run number}
[[ "$build" =~ ^[1-9][0-9]*$ ]]
version="0.6.$build"
app=.build/orbit.app
dmg=".build/Orbit-$version-macOS-arm64.dmg"
plist="$app/Contents/Info.plist"
plutil -replace CFBundleShortVersionString -string "$version" "$plist"
plutil -replace CFBundleVersion -string "$build" "$plist"
bash mac/notarize.sh "$dmg"
unset APPLE_CERTIFICATE APPLE_CERTIFICATE_PASSWORD APPLE_SIGNING_IDENTITY APPLE_ID APPLE_PASSWORD APPLE_TEAM_ID
codesign --verify --strict "$dmg"
spctl --assess --type open --context context:primary-signature "$dmg"
hdiutil verify "$dmg"
check=$(mktemp -d)
volume="$check/volume"
cleanup() {
  if [[ -d "$volume" ]]; then hdiutil detach "$volume" || return 1; fi
  rm -rf "$check"
}
trap cleanup EXIT
hdiutil attach -readonly -nobrowse -mountpoint "$volume" "$dmg"
test "$(readlink "$volume/Applications")" = /Applications
ditto "$volume/orbit.app" "$check/orbit.app"
hdiutil detach "$volume"
contents="$check/orbit.app/Contents"
codesign --verify --deep --strict "$check/orbit.app"
xcrun stapler validate "$check/orbit.app"
spctl --assess --type execute "$check/orbit.app"
test "$(plutil -extract CFBundleShortVersionString raw "$contents/Info.plist")" = "$version"
lipo "$contents/MacOS/orbit" -verify_arch arm64
test -x "$contents/Resources/bootstrap.sh"
tar -xzf "$contents/Resources/host.tgz" -C "$check"
test -s "$check/dist/index.html"
test "$("$check/node_modules/.bin/node" -p process.arch)" = arm64
"$check/node_modules/.bin/node" "$check/mac/agent.ts" --pi | plutil -lint -
