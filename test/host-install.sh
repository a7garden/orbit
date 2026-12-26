#!/bin/bash
# Exercise the packaged installer in a throwaway home. Never register a real job.
set -euo pipefail
cd "$(dirname "$0")/.."
resources="$PWD/.build/orbit.app/Contents/Resources"
box="$(mktemp -d "${TMPDIR%/}/orbit-package.XXXXXXXX")"
box="$(realpath "$box")"
trap 'echo "Installer assertion failed at $LINENO" >&2' ERR
trap 'rm -rf "$box"' EXIT
export HOME="$box/user" PATH="$box/bin:/usr/bin:/bin:/usr/sbin:/sbin"
mkdir -p "$box/bin" "$HOME/.local/bin"
printf '%s\n' '#!/bin/bash' 'printf "%s\n" "$1" >> "$HOME/operations"' > "$box/bin/launchctl"
chmod +x "$box/bin/launchctl"
[[ "$(command -v launchctl)" = "$box/bin/launchctl" ]]
install_host() {
  /bin/bash "$resources/bootstrap.sh"
}
expect_error() {
  local rc=0
  install_host || rc=$?
  [[ "$rc" -eq "$1" ]]
}
mkdir -p "$HOME/.orbit"
touch "$HOME/.orbit/orbit.sqlite"
expect_error 11
[[ ! -e "$HOME/operations" ]]
rm "$HOME/.orbit/orbit.sqlite"
install_host
host="$HOME/.local/share/orbit/host"
plist="$HOME/Library/LaunchAgents/local.orbit.host.plist"
[[ "$(plutil -extract ProgramArguments.0 raw "$plist")" = "$host/node_modules/.bin/node" ]]
[[ "$(plutil -extract ProgramArguments.2 raw "$plist")" = "--pi" ]]
! grep -q ORBIT_SERVE_LOGIN "$plist" || exit 1
[[ "$(stat -f %Lp "$plist")" = "600" ]]
cmp "$host/LICENSE" LICENSE
cmp "$host/dist/index.html" dist/index.html
cmp "$host/server/main.ts" server/main.ts
for module in mobile mobile-devices mobile-push; do
  cmp "$host/server/$module.ts" "server/$module.ts"
done
cmp "$host/server/app-ui.js" server/app-ui.js
cmp "$host/shared/orbit-ui.css" shared/orbit-ui.css
for module in shared/visual shared/intelligence server/visuals server/bounded-file; do
  cmp "$host/$module.ts" "$module.ts"
done
diff -rq plugins "$host/plugins"
test -x "$HOME/.local/bin/orbit"
test -x "$host/node_modules/@earendil-works/pi-env/bin/pi-env-darwin-arm64/pi-env"
cp "$plist" "$box/original"
install_host
cmp "$plist" "$box/original"
[[ "$(tr '\n' ' ' < "$HOME/operations")" = "bootstrap print kickstart " ]]
mkdir "$host/test"
cp test/sdk.integration.ts test/steering.integration.ts "$host/test/"
cd "$host"
node=node_modules/.bin/node
[[ "$("$node" --version)" = v26.15.1 ]]
"$node" --test --test-concurrency=1 test/sdk.integration.ts test/steering.integration.ts
"$node" --input-type=module -e 'await Promise.all(["api","browser","local-pi","agent-host","tools","panels"].map(name=>import("./server/"+name+".ts")))'
"$node" --input-type=module -e 'import {Workspace} from "./workspace.ts"; new Workspace(process.env.HOME+"/.orbit/orbit.sqlite").close()'
cli="$HOME/.local/bin/orbit"
"$cli" backup create "$box/snapshot" > "$box/summary"
"$cli" backup verify "$box/snapshot" > "$box/check"
cmp "$box/summary" "$box/check"
digest="$("$node" -p 'JSON.parse(require("fs").readFileSync(0,"utf8")).digest' < "$box/check")"
"$cli" backup restore "$box/snapshot" --data "$box/restored" --approve "$digest" >/dev/null
test -s "$box/restored/orbit.sqlite"
echo "Packaged host verified: without Pi CLI, existing data, local install, restart, runtime imports."
