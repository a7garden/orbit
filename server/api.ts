import { pluginPackage } from '../plugins/records/contract.ts'
import { preview as previewPlugin } from './plugin-sdk.ts'
import { plugins } from '../shared/plugins.ts'
import { tools } from './tools.ts'
import { allowOrigin, type Tailnet } from './access.ts'
import { Hono } from 'hono'
import { importedStyles } from './terminal-style.ts'
import { serveStatic } from '@hono/node-server/serve-static'
import { bodyLimit } from 'hono/body-limit'
import { streamSSE } from 'hono/streaming'
import type { BrowserManager } from './browser.ts'
import { agentInput } from '../shared/browser.ts'
import { command } from '../shared/model.ts'
import { InputError } from '../workspace.ts'
import type { Engine } from './engine.ts'

export function createAPI(
  engine: Engine,
  authority: string,
  events: EventTarget,
  dist: string,
  browser?: BrowserManager,
  tailnet?: Tailnet,
) {
  const app = new Hono()
  // Loopback by default. Tailscale Serve is a separately enabled, trusted proxy.
  app.use('*', async (c, next) => {
    const socketOrigin = allowOrigin(authority, c.req.raw.headers, tailnet)
    if (!socketOrigin) {
      return c.text('Forbidden', 403)
    }
    c.header(
      'Content-Security-Policy',
      "default-src 'self'; connect-src 'self' " +
        socketOrigin +
        "; img-src 'self' blob: data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    )
    c.header('X-Content-Type-Options', 'nosniff')
    c.header('Referrer-Policy', 'no-referrer')
    c.header('Cache-Control', 'no-store')
    await next()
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
  app.get('/api/terminal/styles', async (c) => c.json(await importedStyles()))
  app.get('/api/pi', async (c) => c.json(await engine.catalog(c.req.query('refresh') === '1')))
  app.get('/api/progress/:id', (c) => {
    const stream = engine.progress(c.req.param('id'))
    return stream ? c.body(stream, 200, { 'Content-Type': 'application/x-ndjson' }) : c.body(null, 204)
  })
  app.get('/api/folder', async (c) =>
    c.json(await engine.folder(c.req.query('id') ?? '', c.req.query('path') ?? '')),
  )
  app.post('/api/tools/refresh', async (c) => {
    engine.tools = await tools()
    events.dispatchEvent(new Event('change'))
    return c.json(engine.tools)
  })
  app.get('/api/deployment', (c) => c.json(engine.rollout()))
  app.get('/api/state', (c) => {
    const count = Number(c.req.query('limit') ?? 100)
    const thread = c.req.query('thread')
    if (!Number.isSafeInteger(count) || count < 1 || count > 1000000 || (thread && thread.length > 64))
      return c.json({ error: '잘못된 조회 범위입니다.' }, 400)
    return c.json({
      ...engine.view(count, thread),
      serveUrl: tailnet ? 'https://' + tailnet.host + '/' : undefined,
    })
  })
  // EventSource is only a change signal. Content is loaded through the same-origin API.
  app.get('/api/events', (c) =>
    streamSSE(c, async (stream) => {
      const signal = () => {
        void stream.writeSSE({ data: 'change' }).catch(() => {})
      }
      const closed = new Promise<void>((resolve) => stream.onAbort(resolve))
      events.addEventListener('change', signal)
      try {
        await stream.writeSSE({ data: engine.instance })
        await closed
      } finally {
        events.removeEventListener('change', signal)
      }
    }),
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
  app.post('/api/browser/:id', bodyLimit({ maxSize: 4096 }), async (c) => {
    if (!browser) return c.json({ error: '브라우저를 사용할 수 없습니다.' }, 404)
    const input = agentInput.safeParse(await c.req.json().catch(() => null))
    if (!input.success) return c.json({ error: '지원하지 않는 브라우저 명령입니다.' }, 400)
    return c.json(await browser.agent(c.req.param('id'), input.data))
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
