#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
app=.build/orbit.app/Contents
icons=.build/Axis.iconset
mkdir -p "$app"/{MacOS,Resources} "$icons"
plutil -lint mac/Info.plist
cp mac/Info.plist "$app/Info.plist"
for n in 16 32 128 256 512; do
  sips -z "$n" "$n" public/axis.png --out "$icons/icon_${n}x${n}.png" >/dev/null
  sips -z "$((n*2))" "$((n*2))" public/axis.png --out "$icons/icon_${n}x${n}@2x.png" >/dev/null
done
iconutil -c icns "$icons" -o "$app/Resources/Axis.icns"
swift_flags=(-parse-as-library -O)
if [[ -n "${MACOSX_DEPLOYMENT_TARGET:-}" ]]; then
  swift_flags+=(-target "$(uname -m)-apple-macosx${MACOSX_DEPLOYMENT_TARGET}")
fi
xcrun swiftc "${swift_flags[@]}" -framework AppKit -framework WebKit -framework Security mac/Language.swift mac/Orbit.swift mac/Notices.swift mac/AppUpdate.swift mac/PermissionDrop.swift -o "$app/MacOS/orbit"
mkdir -p "$app/Resources/locales"
cp web/locales/*.json "$app/Resources/locales/"
test -s "$app/Resources/Axis.icns"
test -x "$app/MacOS/orbit"
if test -f dist/release.json; then
  install -m 600 dist/release.json "$app/Resources/release.json"
else
  rm -f "$app/Resources/release.json"
fi
bash mac/pack.sh
echo "Built .build/orbit.app"
