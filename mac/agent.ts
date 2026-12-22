// Print a LaunchAgent for the current checkout; never install or enable it here.
import { tailnetFrom } from '../server/access.ts'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
const { values } = parseArgs({
  options: { roam: { type: 'boolean' }, pi: { type: 'boolean' }, tailnet: { type: 'boolean' } },
})
const root = resolve(import.meta.dirname, '..')
const node = join(root, 'node_modules/.bin/node')
if (values.pi && values.roam) throw Error('Choose one Pi runtime')
const tailnet = values.tailnet ? tailnetFrom(process.env) : undefined
if (values.tailnet && !tailnet) throw Error('Missing Tailscale Serve host and login')
const args = [node, join(root, 'server/main.ts'), ...(values.pi ? ['--pi'] : values.roam ? ['--roam'] : [])]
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
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>${escape(path)}</string>
  <key>LANG</key><string>en_US.UTF-8</string>
  <key>CUA_DRIVER_RS_TELEMETRY_ENABLED</key><string>0</string>
  ${tailnet ? '<key>ORBIT_SERVE_HOST</key><string>' + escape(tailnet.host) + '</string><key>ORBIT_SERVE_LOGIN</key><string>' + escape(tailnet.login) + '</string>' : ''}
  </dict>
  <key>Umask</key><integer>63</integer>
  <key>StandardOutPath</key><string>${escape(join(home, '.orbit', 'logs', 'host.log'))}</string>
  <key>StandardErrorPath</key><string>${escape(join(home, '.orbit', 'logs', 'error.log'))}</string>
  <key>ExitTimeOut</key><integer>30</integer>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>LimitLoadToSessionType</key><string>Aqua</string>
</dict></plist>`)
