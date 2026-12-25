// Own the preview for exactly one simulator test run. Never attach to an
// existing listener: even a preview may belong to another developer.
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

const udid = process.argv[2]
const devices = JSON.parse(
  execFileSync('xcrun', ['simctl', 'list', 'devices', 'booted', '--json'], { encoding: 'utf8' }),
).devices
if (
  !udid ||
  !Object.entries(devices).some(
    ([runtime, rows]) => runtime.includes('.iOS-') && rows.some((d) => d.udid === udid),
  )
) {
  throw Error('Provide the UDID of a dedicated, booted iOS Simulator.')
}
const port = '48378'
const child = spawn(process.execPath, ['server/main.ts', '--preview', '--port', port], {
  stdio: ['ignore', 'pipe', 'inherit'],
})
const exited = once(child, 'exit')
const lines = createInterface({ input: child.stdout })
let tests
function stop() {
  tests?.kill('SIGTERM')
  child.kill('SIGTERM')
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
try {
  // The host reports readiness only once listen() has succeeded.
  const ready = new Promise((resolve) =>
    lines.on('line', (line) => {
      if (line.includes('preview') && line.includes('http://127.0.0.1:' + port)) resolve(true)
    }),
  )
  if (!(await Promise.race([ready, exited.then(() => false)])))
    throw Error('Could not start isolated Orbit preview')
  const result = join('.build', 'mobile-' + randomUUID() + '.xcresult')
  console.log('Simulator test result:', result)
  tests = spawn(
    'xcodebuild',
    [
      '-project',
      'mobile/ios/Orbit.xcodeproj',
      '-scheme',
      'Orbit',
      '-configuration',
      'Debug',
      '-destination',
      'platform=iOS Simulator,id=' + udid,
      '-derivedDataPath',
      join(process.cwd(), '.build/ios'),
      '-parallel-testing-enabled',
      'NO',
      '-collect-test-diagnostics',
      'never',
      '-resultBundlePath',
      result,
      '-quiet',
      'test-without-building',
    ],
    { stdio: 'inherit' },
  )
  const [code] = await once(tests, 'exit')
  process.exitCode = code ?? 1
} finally {
  lines.close()
  child.kill('SIGTERM')
  await exited
}
