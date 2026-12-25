import { Storage } from './storage.ts'
import { tools } from './tools.ts'
import { loadCloudAccess } from './cloud-access.ts'
import { tailnetFrom } from './access.ts'
import { BrowserManager } from './browser.ts'
import { Server } from 'node:http'
import { MobileDevices } from './mobile-devices.ts'
import { applePush } from './mobile-push.ts'
import { execFile } from 'node:child_process'
import { attachPanels } from './panels.ts'
import { serve } from '@hono/node-server'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, existsSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { Deployment } from './deployment.ts'
import { homedir } from 'node:os'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { installExtension } from './extensions.ts'
import { Workspace } from '../workspace.ts'
import { Engine } from './engine.ts'
import { serverHost, builtins } from './thing-host.ts'
import { createAPI } from './api.ts'
import { LocalPi } from './local-pi.ts'

const { values } = parseArgs({
  options: {
    desktop: { type: 'boolean' },
    'local-shell': { type: 'boolean' },
    pi: { type: 'boolean' },
    preview: { type: 'boolean' },
    extension: { type: 'string', multiple: true },
    port: { type: 'string' },
    data: { type: 'string' },
  },
})
const port = Number(values.port ?? process.env.ORBIT_PORT ?? 47821)
if (!Number.isSafeInteger(port) || port < 1024 || port > 65535) throw Error('올바른 포트 번호를 지정하세요.')
const host = '127.0.0.1'
const dist = fileURLToPath(new URL('../dist', import.meta.url))
if (!existsSync(join(dist, 'index.html'))) throw Error('먼저 npm run build 명령을 실행하세요.')
if (process.platform !== 'win32') process.umask(0o077)
const preview = !!values.preview
const tailnet = preview ? undefined : tailnetFrom(process.env)
if (preview && (values.pi || values.data)) throw Error('미리보기는 별도의 임시 환경을 사용합니다.')
const { makePreview } = preview ? await import('./preview.ts') : { makePreview: null }
const demo = makePreview ? await makePreview() : undefined
const root = demo?.dir ?? resolve(values.data ?? join(homedir(), '.orbit'))
mkdirSync(root, { recursive: true, mode: 0o700 })
const lock = new DatabaseSync(join(root, 'host.lock'))
try {
  lock.exec('BEGIN EXCLUSIVE')
} catch {
  throw Error('이 데이터 폴더의 orbit이 이미 실행 중입니다.')
}

const db = new Workspace(join(root, 'orbit.sqlite'))
for (const folder of values.extension ?? []) await installExtension(folder, builtins, (id) => db.hasApp(id))
const events = new EventTarget()
const deployment = new Deployment(root, dist)
const monitor = deployment.listen(root, events)
if (values.pi || preview) db.requirePiSessions()
const runtime = values.pi || preview ? new LocalPi(join(root, 'sessions'), { preview: demo?.env }) : undefined
const browser = new BrowserManager(
  join(root, 'spaces'),
  (id, url) => {
    try {
      const thread = db.target(id),
        policy = db.effective(thread)
      return (
        !thread.archived &&
        thread.kind !== 'room' &&
        policy.browser &&
        !policy.blockedSites.includes(new URL(url).origin)
      )
    } catch {
      return false
    }
  },
  (id) => db.browserProfile(id),
)
const engine = new Engine(
  db,
  join(root, 'staff'),
  runtime,
  () => events.dispatchEvent(new Event('change')),
  preview,
  (id) => browser.instruction(id, port),
  deployment,
)
engine.tools = await tools()
const storage = new Storage(root, engine)
const installed =
  process.platform === 'darwin' &&
  port === 47821 &&
  values.pi &&
  !preview &&
  root === join(homedir(), '.orbit') &&
  deployment.release
const cloud = installed
  ? loadCloudAccess(join(homedir(), '.local/share/orbit/cloudflare/access.json'))
  : undefined
const shellFile = join(root, 'local-shell.disabled')
const shellAccess =
  preview || tailnet || cloud
    ? undefined
    : {
        forced: !!values['local-shell'],
        set(enabled: boolean) {
          if (enabled) rmSync(shellFile, { force: true })
          else writeFileSync(shellFile, 'disabled\n', { flag: 'wx', mode: 0o600 })
        },
      }
engine.tools.canEnableShell = !!shellAccess && !shellAccess.forced
engine.tools.localShell = !!shellAccess && (shellAccess.forced || !existsSync(shellFile))
// The preview accepts the iOS Simulator only. Never publish a new listener.
function setupMobile(provider?: Awaited<ReturnType<typeof applePush>>) {
  try {
    const address = preview ? 'http://' + host + ':' + port : tailnet ? 'https://' + tailnet.host : undefined
    return { devices: new MobileDevices(root, address, provider), feed: () => db.alertFeed() }
  } catch {
    console.warn('Mobile pairing unavailable: check the device file and permissions.')
  }
}
const mobile = setupMobile(
  tailnet
    ? await applePush(root).catch(() => {
        console.warn('Mobile push unavailable: check the APNs configuration and permissions.')
        return undefined
      })
    : undefined,
)
const api = createAPI(
  engine,
  host + ':' + port,
  events,
  dist,
  browser,
  tailnet,
  storage,
  installed ? { root, feed: () => db.alertFeed() } : undefined,
  cloud,
  shellAccess,
  mobile,
)
let closing = false
async function close(code: number) {
  if (closing) return
  closing = true
  monitor.close()
  closePanels()
  server.close()
  if ('closeAllConnections' in server) server.closeAllConnections()
  await browser.close()
  await engine.close()
  await storage.close()
  await runtime?.close()
  serverHost.close()
  db.close()
  lock.close()
  demo?.close()
  process.exit(code)
}
const server = serve({ fetch: api.fetch, hostname: host, port }, async () => {
  try {
    if (demo) demo.seed(db)
    // Match the UI language, not the launch agent's fixed UTF-8 process locale.
    const language = readFileSync(join(dist, 'index.html'), 'utf8').match(
      /<html\b[^>]*\blang=["']([^"']+)/i,
    )?.[1]
    db.ensureHome(root)
    db.ensureMain(language)
    engine.start()
    storage.start(() => db.policy().backupDays)
    console.log('orbit · ' + engine.mode + ' · http://' + host + ':' + port)
    if (process.platform === 'win32' && process.connected) process.send?.({ ready: port })
    if (values.desktop && process.platform === 'win32') {
      execFile(join(process.env.SystemRoot ?? 'C:\\Windows', 'explorer.exe'), [
        'http://127.0.0.1:' + port + '/',
      ])
    } else if (values.desktop && process.platform === 'darwin') {
      const app = fileURLToPath(new URL('../.build/orbit.app', import.meta.url))
      execFile('/usr/bin/open', ['-n', app, '--args', '--port', String(port)], (err) => {
        if (err) console.error('Mac 앱을 열지 못했습니다. npm run build:mac 실행 여부를 확인하세요.')
      })
    }
  } catch {
    await close(1)
  }
})
if (!(server instanceof Server)) throw new Error('HTTP 서버를 시작할 수 없습니다.')
const closePanels = attachPanels(
  server,
  db,
  port,
  browser,
  tailnet,
  deployment,
  cloud,
  (agent) => !!engine.tools?.localShell && (!agent || engine.mode === 'pi'),
)
server.on('error', () => {
  console.error('서버 포트를 열 수 없습니다.')
  void close(1)
})
if (process.platform === 'win32' && process.connected) {
  process.on('disconnect', () => void close(0))
  process.on('message', (message) => {
    if (message === 'shutdown') void close(0)
  })
}
process.on('SIGTERM', () => void close(0))
process.on('SIGINT', () => void close(0))
