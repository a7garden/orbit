import { BackgroundAlerts } from './background.ts'
import { mobileAPI, type MobileHost } from './mobile.ts'
import { visualRequest } from '../shared/visual.ts'
import { hostname, homedir } from 'node:os'
import { join } from 'node:path'
import { readFile, realpath, lstat } from 'node:fs/promises'
import { pluginPackage } from '../plugins/records/contract.ts'
import { preview as previewPlugin } from './plugin-sdk.ts'
import { plugins } from '../shared/plugins.ts'
import { tools } from './tools.ts'
import type { Tailnet } from './access.ts'
import { authorizedOrigin, type CloudAccess } from './cloud-access.ts'
import { fetchPackage, fetchChannel } from './app-sources.ts'
import { trials } from './app-trial.ts'
import { liveInput } from './app-live.ts'
import { Hono } from 'hono'
import { allowOrigin } from './access.ts'
import { importedStyles, terminalProfiles } from './terminal-style.ts'
import { serveStatic } from '@hono/node-server/serve-static'
import { bodyLimit } from 'hono/body-limit'
import { stream, streamSSE } from 'hono/streaming'
import { deviceInteraction, loginProvider, piLoginRuntime } from './pi-login.ts'
import type { BrowserManager } from './browser.ts'
import { agentInput, profileName } from '../shared/browser.ts'
import { mcpRequest, changeConnector, connectors, inspectConnector } from './connections.ts'
import { searchQuery } from '../shared/preferences.ts'
import { command, messageSend, steering } from '../shared/model.ts'
import { imageCount, imageDataLimit } from '../shared/message-images.ts'
import { InputError } from '../workspace.ts'
import { requestExtension } from './extensions.ts'
import { frameDocument, policyFor } from './widget-frame.ts'
import type { Engine } from './engine.ts'

export function createAPI(
  engine: Engine,
  authority: string,
  events: EventTarget,
  dist: string,
  browser?: BrowserManager,
  tailnet?: Tailnet,
  storage?: import('./storage.ts').Storage,
  background?: { root: string; feed: () => import('./background.ts').BackgroundEvent[] },
  cloud?: CloudAccess,
  shellAccess?: { forced: boolean; set(enabled: boolean): void },
  mobile?: MobileHost,
) {
  const app = new Hono()
  // In-memory event streams, not a device fingerprint or a list of authorized accounts.
  const clients = new Set<{ kind: string; remote: boolean; since: number }>()
  if (background) {
    const alerts = new BackgroundAlerts(background.root, background.feed())
    events.addEventListener('change', () =>
      alerts.change(
        background.feed(),
        [...clients].some((c) => !c.remote && c.kind === 'Mac 앱'),
      ),
    )
  }
  // Loopback by default. Remote clients never inherit local-only endpoints.
  app.use('*', async (c, next) => {
    const socketOrigin = await authorizedOrigin(
      authority,
      c.req.raw.headers,
      tailnet,
      cloud,
      false,
      c.req.method === 'GET' && c.req.path === '/',
    )
    if (!socketOrigin) {
      return c.text('Forbidden', 403)
    }
    c.header(
      'Content-Security-Policy',
      // xterm generates theme and glyph styles at runtime; never allow inline scripts.
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' " +
        socketOrigin +
        "; img-src 'self' blob: data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    )
    c.header('X-Content-Type-Options', 'nosniff')
    c.header('Referrer-Policy', 'no-referrer')
    c.header('Cache-Control', 'no-store')
    await next()
  })
  app.get('/widget-frame', (c) => {
    const origins = engine.appNetwork(
      c.req.query('project') ?? '',
      c.req.query('target') ?? 'home',
      c.req.query('release') ?? '',
    )
    c.header('Content-Security-Policy', policyFor(origins))
    c.header(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=(), usb=(), clipboard-read=(), clipboard-write=()',
    )
    return c.html(frameDocument)
  })
  app.get('/icons/:id', (c) => {
    const image = engine.picture(c.req.param('id'))
    if (!image) return c.notFound()
    return c.body(new Uint8Array(image), 200, {
      'Content-Type': 'image/png',
      'Cache-Control': 'private, max-age=86400, immutable',
    })
  })
  app.use('/api/*', async (c, next) => {
    if (c.req.path !== '/api/events' && c.req.header('X-Orbit-Client') !== '1')
      return c.json({ error: '로컬 클라이언트만 접속할 수 있습니다.' }, 403)
    await next()
  })
  if (mobile) app.route('/api/mobile', mobileAPI(engine, authority, events, mobile))
  app.post('/api/extensions/:id/:method', bodyLimit({ maxSize: 131072 }), async (c) => {
    if (c.req.header('Content-Type')?.split(';')[0] !== 'application/json')
      return c.json({ error: 'JSON 요청이 필요합니다.' }, 415)
    const page = engine.page(c.req.param('id'))
    const input = await c.req.json().catch(() => undefined)
    if (input === undefined || !/^[a-z][a-z0-9-]{0,47}$/.test(c.req.param('method')))
      return c.json({ error: '확장 요청을 확인하세요.' }, 400)
    return c.json({ value: await requestExtension(page, c.req.param('method'), input) })
  })
  const trial = trials()
  app.post('/api/studio/trial', bodyLimit({ maxSize: 256 * 1024 }), async (c) => {
    try {
      return c.json(trial(await c.req.json()))
    } catch {
      return c.json({ error: '미리보기에서 이 작업을 실행할 수 없습니다.' }, 400)
    }
  })
  app.post('/api/studio/source', bodyLimit({ maxSize: 1024 }), async (c) => {
    const data = await c.req.json<{ source: string; catalog?: boolean }>().catch(() => null)
    if (data?.catalog === true) return c.json(await fetchChannel(data.source))
    return c.json(await fetchPackage(data?.source ?? ''))
  })
  app.post('/api/studio/live', bodyLimit({ maxSize: 8192 }), async (c) => {
    const input = liveInput.safeParse(await c.req.json().catch(() => null))
    if (!input.success) return c.json({ error: '잘못된 연결 요청입니다.' }, 400)
    const stream = engine.appLive(input.data, c.req.raw.signal)
    return stream ? c.body(stream, 200, { 'Content-Type': 'application/x-ndjson' }) : c.body(null, 204)
  })
  app.get('/api/studio', (c) => c.json(engine.library(c.req.query('project') ?? '', c.req.query('page'))))
  app.get('/api/studio/:id', (c) => c.json(engine.design(c.req.param('id'))))
  app.post('/api/plugins/preview', bodyLimit({ maxSize: 65536 }), async (c) => {
    if (c.req.header('Content-Type')?.split(';')[0] !== 'application/json')
      return c.json({ error: 'JSON 요청이 필요합니다.' }, 415)
    const pkg = pluginPackage.safeParse(await c.req.json().catch(() => null))
    if (!pkg.success) return c.json({ error: '플러그인 정의를 확인하세요.' }, 400)
    return c.json(previewPlugin(pkg.data))
  })
  app.get('/api/plugins/release', (c) =>
    c.json(
      previewPlugin(
        engine.pluginRelease(
          c.req.query('project') ?? '',
          c.req.query('id') ?? '',
          Number(c.req.query('version')),
        ),
      ),
    ),
  )
  app.get('/api/audit', (c) =>
    c.json(
      engine.history(
        c.req.query('project') ?? '',
        c.req.query('before') === undefined ? undefined : Number(c.req.query('before')),
        c.req.query('after') === undefined ? undefined : Number(c.req.query('after')),
      ),
    ),
  )
  app.get('/api/agent-jobs', (c) =>
    c.json(engine.agentJobs(c.req.query('project') ?? '', c.req.query('before'))),
  )
  app.get('/api/agent-jobs/:id', (c) =>
    c.json(engine.agentJob(c.req.query('project') ?? '', c.req.param('id'), c.req.query('brief') === '1')),
  )
  app.get('/api/rules', (c) => c.json(engine.rules(c.req.query('project') ?? '')))
  app.get('/api/plugins/drafts', (c) =>
    c.json(engine.drafts(c.req.query('project') ?? '', c.req.query('request'))),
  )
  app.get('/api/plugins/installed', (c) => c.json(engine.plugins(c.req.query('project') ?? '')))
  app.get('/api/plugins', (c) => c.json({ version: 1, plugins }))
  app.get('/api/things', (c) =>
    c.json(
      engine.search(c.req.query('project') ?? '', c.req.query('q') ?? '', Number(c.req.query('offset') ?? 0)),
    ),
  )
  app.get('/api/pages/:id/actions', (c) => c.json(engine.actions(c.req.param('id'))))
  app.get('/api/pages/:id', (c) => c.json(engine.page(c.req.param('id'))))
  app.get('/api/apps/inspect', (c) =>
    c.json(
      engine.inspect(c.req.query('project') ?? '', c.req.query('app') ?? '', c.req.query('action') ?? ''),
    ),
  )
  app.get('/api/apps', (c) =>
    c.json(engine.apps(c.req.query('project') ?? '', c.req.query('app'), c.req.query('action'))),
  )
  app.get('/api/terminal/profiles', async (c) => {
    if (!shellAccess || !allowOrigin(authority, c.req.raw.headers))
      return c.json({ styles: await importedStyles(), herdr: {}, shell: 'unavailable' })
    return c.json({
      ...(await terminalProfiles()),
      shell: shellAccess.forced ? 'flag' : engine.tools?.localShell ? 'on' : 'off',
    })
  })
  app.post('/api/terminal/shell/:mode', (c) => {
    const mode = c.req.param('mode')
    if (
      !shellAccess ||
      shellAccess.forced ||
      !engine.tools ||
      !allowOrigin(authority, c.req.raw.headers, undefined, true) ||
      !['on', 'off'].includes(mode) ||
      c.req.header('X-Orbit-Confirm') !== 'shell-' + mode
    )
      return c.text('Forbidden', 403)
    const enabled = mode === 'on'
    if (!!engine.tools.localShell !== enabled) {
      shellAccess.set(enabled)
      engine.tools.localShell = enabled
      events.dispatchEvent(new Event('change'))
    }
    return c.json({ enabled })
  })
  app.get('/api/terminal/styles', async (c) => c.json(await importedStyles()))
  // Only built-in Pi device flows on a direct local connection. Never pass
  // credentials, provider errors or user-supplied redirect URLs to the web app.
  const localLogin = (headers: Headers, write = false) =>
    !!shellAccess &&
    !tailnet &&
    !cloud &&
    engine.mode === 'pi' &&
    allowOrigin(authority, headers, undefined, write)
  let authenticating = false
  app.get('/api/pi/accounts', async (c) => {
    if (!localLogin(c.req.raw.headers)) return c.json({ error: 'local only' }, 403)
    try {
      const runtime = await piLoginRuntime()
      try {
        return c.json({
          configured: (await runtime.listCredentials()).map((item) => item.providerId).filter(loginProvider),
        })
      } finally {
        await runtime.dispose()
      }
    } catch {
      return c.json({ error: 'unavailable' }, 503)
    }
  })
  app.post('/api/pi/login/:provider', (c) => {
    const id = c.req.param('provider')
    if (
      !localLogin(c.req.raw.headers, true) ||
      !loginProvider(id) ||
      c.req.header('X-Orbit-Confirm') !== 'login-' + id
    )
      return c.json({ error: 'local only' }, 403)
    if (authenticating) return c.json({ error: 'busy' }, 409)
    authenticating = true
    c.header('Content-Type', 'application/x-ndjson')
    return stream(c, async (output) => {
      const controller = new AbortController()
      output.onAbort(() => controller.abort())
      const signal = AbortSignal.any([controller.signal, c.req.raw.signal, AbortSignal.timeout(600000)])
      try {
        const runtime = await piLoginRuntime()
        try {
          signal.throwIfAborted()
          await runtime.login(
            id,
            'oauth',
            deviceInteraction(id, signal, (challenge) => {
              void output.writeln(JSON.stringify(challenge)).catch(() => controller.abort())
            }),
          )
        } finally {
          await runtime.dispose()
        }
        if (!signal.aborted) await output.writeln('{"done":true}')
      } catch {
        if (!controller.signal.aborted) await output.writeln('{"failed":true}').catch(() => {})
      } finally {
        authenticating = false
      }
    })
  })
  app.get('/api/pi', async (c) => c.json(await engine.catalog(c.req.query('refresh') === '1')))
  app.get('/api/progress/:id', (c) => {
    const stream = engine.progress(c.req.param('id'), c.req.header('X-Orbit-Progress') === 'append')
    return stream ? c.body(stream, 200, { 'Content-Type': 'application/x-ndjson' }) : c.body(null, 204)
  })
  app.get('/api/project-branch', async (c) => {
    const root = engine.projectRoot(c.req.query('id') ?? '')
    const path = join(root, '.git', 'HEAD')
    try {
      const info = await lstat(path)
      if (info.isFile() && info.nlink === 1 && info.size <= 512 && (await realpath(path)) === path) {
        const head = (await readFile(path, 'utf8')).trim()
        if (/^ref: refs\/heads\/[^\x00-\x20\x7f]+$/.test(head)) return c.json({ branch: head.slice(16) })
        if (/^[a-f0-9]{40,64}$/.test(head)) return c.json({ branch: head.slice(0, 10) })
      }
    } catch {
      /* A project can just be a folder. */
    }
    return c.json({ branch: null })
  })
  app.get('/api/project-git', async (c) => c.json(await engine.repo(c.req.query('id') ?? '')))
  app.get('/api/review/:id', (c) => {
    if (!localLogin(c.req.raw.headers)) return c.json({ error: 'local only' }, 403)
    return c.json(engine.review(c.req.param('id'), c.req.query('path')))
  })
  app.post('/api/review/:id', bodyLimit({ maxSize: 8192 }), async (c) => {
    const id = c.req.param('id')
    if (!localLogin(c.req.raw.headers, true) || c.req.header('X-Orbit-Confirm') !== id)
      return c.json({ error: 'local only' }, 403)
    const body = await c.req.json<{ path: string }>()
    if (typeof body.path !== 'string') return c.json({ error: '파일 확인이 필요합니다.' }, 400)
    await engine.undo(id, body.path)
    return c.json({ ok: true })
  })
  app.get('/api/project-changes', async (c) => {
    if (!shellAccess || cloud || tailnet || !allowOrigin(authority, c.req.raw.headers))
      return c.json({ error: 'local only' }, 403)
    try {
      return c.json(await engine.changes(c.req.query('id') ?? ''))
    } catch {
      return c.json({ error: 'Git 변경 내역을 읽지 못했습니다.' }, 400)
    }
  })
  app.get('/api/folder', async (c) =>
    c.json(await engine.folder(c.req.query('id') ?? '', c.req.query('path') ?? '')),
  )
  app.post('/api/tools/refresh', async (c) => {
    const refreshed = await tools()
    engine.tools = {
      ...refreshed,
      localShell: engine.tools?.localShell,
      canEnableShell: engine.tools?.canEnableShell,
    }
    events.dispatchEvent(new Event('change'))
    return c.json(
      allowOrigin(authority, c.req.raw.headers) ? engine.tools : { ...engine.tools, canEnableShell: false },
    )
  })
  app.get('/api/deployment', (c) => c.json(engine.rollout()))
  if (storage) {
    app.get('/api/storage/health', async (c) => c.json(await storage.health()))
    app.get('/api/storage', async (c) => c.json(await storage.info()))
    app.post('/api/storage/backup', async (c) => c.json({ id: await storage.create() }))
    app.post('/api/storage/prune/:id', async (c) => {
      const id = c.req.param('id')
      if (c.req.header('Host') !== authority || c.req.header('X-Orbit-Confirm') !== id)
        return c.json({ error: '호스트에서 삭제 대상을 확인하세요.' }, 403)
      return c.json({ id: await storage.remove(id) })
    })
    app.post('/api/storage/restore/:id', async (c) =>
      c.json({ folder: await storage.restore(c.req.param('id')) }),
    )
  }
  app.get('/api/connectors', async (c) =>
    c.json(await connectors(engine.projectRoot(c.req.query('project') ?? ''))),
  )
  app.post('/api/connectors/:name/config', bodyLimit({ maxSize: 2048 }), async (c) => {
    if (c.req.header('Host') !== authority)
      return c.json({ error: '호스트 Mac에서만 설정할 수 있습니다.' }, 403)
    if (c.req.header('Content-Type')?.split(';')[0] !== 'application/json')
      return c.json({ error: 'JSON 요청이 필요합니다.' }, 415)
    if (engine.rollout().held) return c.json({ error: '업데이트 후 다시 시도하세요.' }, 409)
    await changeConnector(
      engine.projectRoot(c.req.query('project') ?? ''),
      c.req.param('name'),
      c.req.header('X-Orbit-Confirm') ?? '',
      await c.req.json().catch(() => null),
    )
    return c.json({ ok: true })
  })
  app.post('/api/connectors/:name/ask', bodyLimit({ maxSize: 16384 }), async (c) => {
    if (c.req.header('Host') !== authority) return c.json({ error: '호스트에서만 요청할 수 있습니다.' }, 403)
    if (c.req.header('Content-Type')?.split(';')[0] !== 'application/json')
      return c.json({ error: 'JSON 요청이 필요합니다.' }, 415)
    const input = mcpRequest.safeParse(await c.req.json().catch(() => null))
    if (!input.success) return c.json({ error: '조회할 봇과 입력값을 확인하세요.' }, 400)
    return c.json({
      id: await engine.askConnector(
        c.req.query('project') ?? '',
        c.req.param('name'),
        c.req.header('X-Orbit-Confirm') ?? '',
        input.data,
      ),
    })
  })
  app.post('/api/connectors/:name/check', async (c) => {
    if (c.req.header('Host') !== authority)
      return c.json({ error: '호스트 Mac에서만 점검할 수 있습니다.' }, 403)
    return c.json(
      await inspectConnector(
        engine.projectRoot(c.req.query('project') ?? ''),
        c.req.param('name'),
        c.req.header('X-Orbit-Confirm') ?? '',
      ),
    )
  })
  app.get('/api/messages', (c) => {
    const query = searchQuery.safeParse(c.req.query())
    if (!query.success) return c.json({ error: '검색 조건을 확인하세요.' }, 400)
    return c.json(engine.messages(query.data))
  })
  app.get('/api/transcript/:id', (c) => {
    c.header('Content-Disposition', 'attachment; filename="orbit-conversation.json"')
    return c.json(engine.transcript(c.req.param('id')))
  })
  app.post('/api/steer', bodyLimit({ maxSize: 64000 }), async (c) => {
    if (!allowOrigin(authority, c.req.raw.headers, undefined, true))
      return c.json({ error: '호스트에서만 추가 지시를 보낼 수 있습니다.' }, 403)
    const input = steering.safeParse(await c.req.json().catch(() => null))
    if (!input.success) return c.json({ error: '추가 지시를 확인하세요.' }, 400)
    return c.json({ status: await engine.steer(input.data) })
  })
  app.post('/api/questions/:id', bodyLimit({ maxSize: 24000 }), async (c) => {
    if (!allowOrigin(authority, c.req.raw.headers, undefined, true))
      return c.json({ error: '호스트에서 응답하세요.' }, 403)
    const body = await c.req.json<{ value?: unknown }>().catch(() => null)
    if (!body || !engine.answerQuestion(c.req.param('id'), body.value))
      return c.json({ error: '이미 처리했거나 만료된 요청입니다.' }, 409)
    return c.json({ ok: true })
  })
  app.get('/api/state', (c) => {
    const count = Number(c.req.query('limit') ?? 100)
    const thread = c.req.query('thread')
    if (!Number.isSafeInteger(count) || count < 1 || count > 1000000 || (thread && thread.length > 64))
      return c.json({ error: '잘못된 조회 범위입니다.' }, 400)
    const view = engine.view(count, thread, c.req.query('focus'))
    const local = !!allowOrigin(authority, c.req.raw.headers)
    return c.json({
      ...view,
      projectChanges: !!shellAccess && !cloud && !tailnet && local,
      ...(!local
        ? {
            questions: [],
            reviews: [],
            steerable: [],
            tools: view.tools && { ...view.tools, canEnableShell: false },
          }
        : {}),
      webUrl: cloud ? 'https://' + cloud.host + '/' : undefined,
      serveUrl: tailnet ? 'https://' + tailnet.host + '/' : undefined,
    })
  })
  app.get('/api/connections', async (c) => {
    const installed = Boolean(engine.mode !== 'preview' && engine.deployment?.release)
    const updatesRoot = join(homedir(), '.local/share/orbit/updates')
    const agentPlistPath = join(homedir(), 'Library/LaunchAgents/local.orbit.update.plist')
    let enrolled = false
    let agentInstalled = false
    let update:
      | {
          status: string
          checkedAt: number
          target?: string
          candidate?: { version: string; revision: string }
          rejected?: { revision: string; reason: string }
        }
      | undefined
    if (installed) {
      enrolled = await lstat(join(updatesRoot, 'source.json'))
        .then((s) => s.isFile())
        .catch(() => false)
      agentInstalled = await lstat(agentPlistPath)
        .then((s) => s.isFile())
        .catch(() => false)
      try {
        const value = JSON.parse(await readFile(join(updatesRoot, 'status.json'), 'utf8'))
        const checkedAt = Date.parse(value.checkedAt)
        if (
          typeof value.status === 'string' &&
          /^[a-z0-9-]{1,72}$/.test(value.status) &&
          Number.isFinite(checkedAt)
        ) {
          update = {
            status: value.status,
            checkedAt,
            ...(typeof value.target === 'string' && /^[0-9a-f]{40}$/.test(value.target)
              ? { target: value.target }
              : {}),
          }
        }
      } catch {
        /* The independent updater may not be enrolled. */
      }
      if (update) {
        try {
          const ready = JSON.parse(await readFile(join(updatesRoot, 'candidate/ready.json'), 'utf8'))
          if (/^[0-9a-f]{40}$/.test(ready.revision) && /^\d+\.\d+\.\d+$/.test(ready.version)) {
            update.candidate = { version: ready.version, revision: ready.revision }
          }
        } catch {}
        try {
          const rej = JSON.parse(await readFile(join(updatesRoot, 'rejected.json'), 'utf8'))
          if (
            /^[0-9a-f]{40}$/.test(rej.revision) &&
            typeof rej.reason === 'string' &&
            /^[a-z0-9-]{1,72}$/.test(rej.reason)
          ) {
            update.rejected = { revision: rej.revision, reason: rej.reason }
          }
        } catch {}
      }
    }
    return c.json({
      machine: engine.mode === 'preview' ? 'Preview' : hostname(),
      clients: [...clients],
      updater: installed ? { enrolled, agentInstalled } : undefined,
      update,
    })
  })
  // EventSource is only a change signal. Content is loaded through the same-origin API.
  app.get('/api/events', (c) =>
    streamSSE(c, async (stream) => {
      const signal = () => {
        void stream.writeSSE({ data: 'change' }).catch(() => {})
      }
      const closed = new Promise<void>((resolve) => stream.onAbort(resolve))
      const client = {
        kind:
          c.req.query('app') === 'mac'
            ? 'Mac 앱'
            : /iPhone|iPad|Android|Mobile/i.test(c.req.header('User-Agent') ?? '')
              ? '모바일 웹'
              : '웹',
        remote: c.req.header('Host') !== authority,
        since: Date.now(),
      }
      const reveal = (e: Event) => {
        void stream
          .writeSSE({ event: 'browser-open', data: (e as CustomEvent<string>).detail })
          .catch(() => {})
      }
      if (!client.remote) events.addEventListener('browser-open', reveal)
      clients.add(client)
      events.addEventListener('change', signal)
      try {
        await stream.writeSSE({ data: engine.instance })
        await closed
      } finally {
        events.removeEventListener('browser-open', reveal)
        clients.delete(client)
        events.removeEventListener('change', signal)
      }
    }),
  )
  app.post('/api/visual', bodyLimit({ maxSize: 1024 }), async (c) => {
    if (c.req.header('Content-Type')?.split(';')[0] !== 'application/json')
      return c.json({ error: 'json' }, 415)
    const parsed = visualRequest.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'input' }, 400)
    const png = engine.visual(parsed.data.run, parsed.data.source)
    return png ? c.json({ data: Buffer.from(png).toString('base64') }) : c.json({ error: 'unavailable' }, 404)
  })
  app.get('/api/message-images/:id/:slot', (c) => {
    const slot = Number(c.req.param('slot'))
    if (!Number.isInteger(slot) || slot < 1 || slot > 999) return c.notFound()
    const png = engine.image(c.req.param('id'), slot)
    return png ? c.body(new Uint8Array(png), 200, { 'Content-Type': 'image/png' }) : c.notFound()
  })
  // Keep the normal command limit in place; only image messages get a larger body.
  app.post(
    '/api/message-images',
    bodyLimit({
      maxSize: imageCount * imageDataLimit + 256 * 1024,
      onError: (c) => c.json({ error: '이미지 용량을 줄여 주세요.' }, 413),
    }),
    async (c) => {
      if (c.req.header('Content-Type')?.split(';')[0] !== 'application/json')
        return c.json({ error: 'JSON 요청이 필요합니다.' }, 415)
      const data = messageSend.safeParse(await c.req.json().catch(() => null))
      if (!data.success || !data.data.images)
        return c.json({ error: '이미지와 메시지 길이를 확인하세요.' }, 400)
      return c.json({ id: await engine.execute(data.data) })
    },
  )
  app.post(
    '/api/commands',
    bodyLimit({
      maxSize: 256 * 1024,
      onError: (c) => c.json({ error: '요청 크기를 줄여 주세요.' }, 413),
    }),
    async (c) => {
      if (c.req.header('Content-Type')?.split(';')[0] !== 'application/json')
        return c.json({ error: 'JSON 요청이 필요합니다.' }, 415)
      const data = command.safeParse(await c.req.json().catch(() => null))
      if (!data.success) return c.json({ error: '입력한 내용과 길이를 확인하세요.' }, 400)
      return c.json({ id: await engine.execute(data.data) })
    },
  )
  app.post('/api/browser/:id/profile/:name', async (c) => {
    const id = c.req.param('id')
    const profile = profileName.safeParse(c.req.param('name'))
    if (
      !browser ||
      !profile.success ||
      c.req.header('X-Orbit-Confirm') !== id ||
      !allowOrigin(authority, c.req.raw.headers, undefined, true)
    )
      return c.json({ error: '호스트에서 프로필을 확인하세요.' }, 403)
    await browser.switchProfile(id, () => engine.setProfile(id, profile.data))
    return c.json({ ok: true })
  })
  app.post('/api/browser/:id/clear', async (c) => {
    if (!browser || c.req.header('Host') !== authority)
      return c.json({ error: '호스트 Mac에서만 정리할 수 있습니다.' }, 403)
    const id = c.req.param('id')
    if (c.req.header('X-Orbit-Confirm') !== id) return c.json({ error: '대화 ID 확인이 필요합니다.' }, 400)
    engine.browserAllowed(id)
    if ((c.req.header('X-Orbit-Profile') ?? 'private') !== engine.profile(id))
      return c.json({ error: '프로필이 변경되었습니다.' }, 409)
    await browser.clear(id)
    return c.json({ ok: true })
  })
  app.post('/api/browser/:id', bodyLimit({ maxSize: 4096 }), async (c) => {
    if (!browser) return c.json({ error: '브라우저를 사용할 수 없습니다.' }, 404)
    const input = agentInput.safeParse(await c.req.json().catch(() => null))
    if (!input.success) return c.json({ error: '지원하지 않는 브라우저 명령입니다.' }, 400)
    if (!engine.browserAllowed(c.req.param('id')))
      return c.json({ error: '브라우저 제어가 차단되었습니다.' }, 403)
    const id = c.req.param('id')
    if (
      (input.data.action === 'open' || engine.profile(id) !== 'private') &&
      c.req.header('Host') !== authority
    )
      return c.json({ error: '호스트에서만 요청할 수 있습니다.' }, 403)
    return c.json(
      await browser.agent(id, input.data, () => {
        events.dispatchEvent(new CustomEvent('browser-open', { detail: id }))
      }),
    )
  })
  app.onError((error, c) => {
    if (error instanceof InputError) return c.json({ error: error.message }, 409)
    if (error.message.includes('UNIQUE constraint failed'))
      return c.json({ error: '이미 사용 중인 이름 또는 폴더입니다.' }, 409)
    if (error.message.includes('FOREIGN KEY constraint failed'))
      return c.json({ error: '연결할 항목을 찾을 수 없습니다.' }, 409)
    return c.json({ error: '요청을 완료하지 못했습니다. 상태를 확인한 후 다시 시도하세요.' }, 500)
  })
  app.get('*', serveStatic({ root: dist }))
  return app
}
