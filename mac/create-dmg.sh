#!/bin/bash
set -euo pipefail
app=${1:?Expected app bundle}
dmg=${2:?Expected output DMG}
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
ditto "$app" "$stage/orbit.app"
ln -s /Applications "$stage/Applications"
hdiutil create -volname Orbit -fs HFS+ -format UDZO -srcfolder "$stage" "$dmg"
