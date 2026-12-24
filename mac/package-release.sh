#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
build=${1:?Expected GitHub run number}
[[ "$build" =~ ^[1-9][0-9]*$ ]]
version="0.6.$build"
app=.build/orbit.app
zip=".build/Orbit-$version-macOS-arm64.zip"
plist="$app/Contents/Info.plist"
plutil -replace CFBundleShortVersionString -string "$version" "$plist"
plutil -replace CFBundleVersion -string "$build" "$plist"
bash mac/notarize.sh
unset APPLE_CERTIFICATE APPLE_CERTIFICATE_PASSWORD APPLE_SIGNING_IDENTITY APPLE_ID APPLE_PASSWORD APPLE_TEAM_ID
ditto -c -k --keepParent "$app" "$zip"

check=$(mktemp -d)
trap 'rm -rf "$check"' EXIT
ditto -x -k "$zip" "$check"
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
