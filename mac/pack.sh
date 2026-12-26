#!/bin/bash
# Build an offline payload from the lockfile, never from the installed user's host.
set -euo pipefail
cd "$(dirname "$0")/.."
test -s dist/index.html || { echo "Run npm run build first." >&2; exit 1; }
resources=.build/orbit.app/Contents/Resources
stage="$(mktemp -d "$PWD/.build/runtime.XXXXXXXX")"
trap 'rm -rf "$stage"; rm -f "$stage.tgz"' EXIT
cp LICENSE package.json package-lock.json workspace.ts "$stage"
mkdir "$stage"/{mac,server,shared}
cp mac/agent.ts "$stage/mac/"
cp server/*.ts server/schema.sql server/app-ui.js "$stage/server/"
cp shared/*.ts shared/orbit-ui.css "$stage/shared/"
mkdir "$stage/plugins"
for dir in plugins/*/; do
  mkdir "$stage/$dir"
  for file in "$dir"*.ts "$dir"*.tsx "$dir"*.css "$dir"plugin.json; do
    if [ -f "$file" ]; then cp "$file" "$stage/$dir"; fi
  done
done
cp -R dist "$stage/"
(
  cd "$stage"
  npm ci --omit=dev --ignore-scripts --no-fund --no-audit --prefer-offline
)
install -m 700 "$(realpath node_modules/.bin/node)" "$stage/node_modules/.bin/node"
"$stage/node_modules/.bin/node" "$stage/mac/agent.ts" --pi | plutil -lint -
COPYFILE_DISABLE=1 tar -C "$stage" -czf "$stage.tgz" mac server shared plugins dist workspace.ts LICENSE package.json package-lock.json node_modules
mv "$stage.tgz" "$resources/host.tgz"
install -m 700 mac/bootstrap.sh "$resources/bootstrap.sh"
install -m 700 mac/orbit "$resources/orbit"
