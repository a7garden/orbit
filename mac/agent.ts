// Print a LaunchAgent for the current checkout; never install or enable it here.
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
const { values } = parseArgs({ options: { roam: { type: 'boolean' } } })
const root = resolve(import.meta.dirname, '..')
const node = join(root, 'node_modules/.bin/node')
const args = [node, join(root, 'server/main.ts'), ...(values.roam ? ['--roam'] : [])]
const escape = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const home = homedir()
const path = [
  join(root, 'node_modules/.bin'),
  join(home, '.local/bin'),
  '/opt/homebrew/bin',
  '/usr/local/bin',
  '/usr/bin',
  '/bin',
  '/usr/sbin',
  '/sbin',
].join(':')
console.log(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>local.orbit.host</string>
  <key>ProgramArguments</key><array>${args.map((s) => '<string>' + escape(s) + '</string>').join('')}</array>
  <key>WorkingDirectory</key><string>${escape(root)}</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>${escape(path)}</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>LimitLoadToSessionType</key><string>Aqua</string>
</dict></plist>`)
