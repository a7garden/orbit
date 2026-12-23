#!/bin/bash
# Invoked only by the owner's explicit setup action in the Mac shell.
set -euo pipefail
umask 077
resources="$(cd "$(dirname "$0")" && pwd)"
base="$HOME/.local/share/orbit"
agent="$HOME/Library/LaunchAgents/local.orbit.host.plist"
domain="gui/$(id -u)"
if [[ -f "$agent" ]]; then
  # Never replace an existing agent, PATH, tailnet identity or runtime selection.
  [[ "$(plutil -extract Label raw "$agent")" = "local.orbit.host" ]] || exit 12
  if launchctl print "$domain/local.orbit.host" >/dev/null 2>&1; then
    launchctl kickstart "$domain/local.orbit.host"
  else
    launchctl bootstrap "$domain" "$agent"
  fi
  exit 0
fi
[[ ! -e "$base/host" && ! -e "$HOME/.orbit/orbit.sqlite" ]] || exit 11
mkdir -p "$base" "$HOME/.local/bin" "$HOME/.orbit/logs" "$(dirname "$agent")"
stage="$(mktemp -d "$base/install.XXXXXXXX")"
trap 'rm -rf "$stage"' EXIT
tar -xzf "$resources/host.tgz" -C "$stage"
test -x "$stage/node_modules/.bin/node"
test -s "$stage/dist/index.html"
test -s "$stage/server/main.ts"
test -s "$stage/plugins/generated/server.ts"
test -s "$stage/plugins/generated/agent.ts"
mv "$stage" "$base/host"
node="$base/host/node_modules/.bin/node"
"$node" "$base/host/mac/agent.ts" --pi > "$base/host/agent.tmp"
plutil -lint "$base/host/agent.tmp"
# This is a new, local-only install. No account or permission setup is implicit.
ln "$base/host/agent.tmp" "$agent"
rm "$base/host/agent.tmp"
if [[ ! -e "$HOME/.local/bin/orbit" ]]; then
  install -m 700 "$resources/orbit" "$HOME/.local/bin/orbit"
fi
launchctl bootstrap "$domain" "$agent"
