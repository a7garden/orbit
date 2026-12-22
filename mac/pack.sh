#!/bin/bash
# Build an offline payload from the lockfile, never from the installed user's host.
set -euo pipefail
cd "$(dirname "$0")/.."
test -s dist/index.html || { echo "Run npm run build first." >&2; exit 1; }
resources=.build/orbit.app/Contents/Resources
stage="$(mktemp -d "$PWD/.build/runtime.XXXXXXXX")"
trap 'rm -rf "$stage"; rm -f "$stage.tgz"' EXIT
cp package.json package-lock.json workspace.ts "$stage"
mkdir "$stage"/{mac,server,shared,roam}
cp mac/agent.ts "$stage/mac/"
cp server/*.ts server/schema.sql "$stage/server/"
cp shared/*.ts "$stage/shared/"
cp roam/*.ts roam/*.json roam/README.md "$stage/roam/"
cp -R dist "$stage/"
(
  cd "$stage"
  npm ci --omit=dev --ignore-scripts --no-fund --no-audit --prefer-offline
)
install -m 700 "$(realpath node_modules/.bin/node)" "$stage/node_modules/.bin/node"
"$stage/node_modules/.bin/node" "$stage/mac/agent.ts" --pi | plutil -lint -
COPYFILE_DISABLE=1 tar -C "$stage" -czf "$stage.tgz" mac server shared roam dist workspace.ts package.json package-lock.json node_modules
mv "$stage.tgz" "$resources/host.tgz"
install -m 700 mac/bootstrap.sh "$resources/bootstrap.sh"
install -m 700 mac/orbit "$resources/orbit"
