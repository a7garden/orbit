import { hostname } from 'node:os'
import { randomUUID } from 'node:crypto'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { visualRequest } from '../shared/visual.ts'
import { active, command, pending, type Run, type View } from '../shared/model.ts'
import { forThread } from '../shared/preferences.ts'
import { taskPreview } from '../shared/tasks.ts'
import { allowOrigin } from './access.ts'
import type { Engine } from './engine.ts'
import type { BackgroundEvent } from './background.ts'
import { MobileDevices, registration } from './mobile-devices.ts'

export type MobileHost = { devices: MobileDevices; feed: () => BackgroundEvent[] }
const id = z.string().uuid()
const query = z.strictObject({
  thread: id.optional(),
  focus: id.optional(),
  limit: z.int().min(1).max(200).default(40),
})
const watch = z.strictObject({ version: id, run: id.optional() })
const pair = z.strictObject({ code: z.string().regex(/^\d{8}$/), name: z.enum(['iPhone', 'iPad']) })

// Keep privileged decisions on the host when a phone cannot show all the evidence.
function reviewable(r: Run) {
  return !r.native_app && !r.isolated && !r.connector && !r.parent_run && !r.imageSlots?.length && !r.round_id
}
export function mobileView(view: View, thread?: string) {
  const questions = new Set(view.questions?.map((q) => q.run))
  const latest = new Map(view.latest?.map((r) => [r.thread, r]))
  const threads = view.threads
    .filter((t) => !t.archived)
    .map((t) => {
      const grants = forThread(view, t)
      return {
        id: t.id,
        name: t.name,
        kind: t.kind,
        role: t.role,
        project: t.project,
        main: t.main,
        paused: t.paused,
        archived: t.archived,
        icon: t.icon?.startsWith('crew:') ? t.icon : undefined,
        members: t.members,
        roomRevision: t.roomRevision,
        approve: grants.approve,
        tools: grants.tools,
        engine: grants.engine,
        latest: latest.get(t.id),
      }
    })
  const ids = new Set(threads.map((t) => t.id))
  const alerts = view.runs
    .filter((r) => ids.has(r.thread) && (pending(r.phase) || r.unread))
    .map((r) => ({
      id: r.id,
      thread: r.thread,
      phase: r.phase,
      created: r.created,
      question: questions.has(r.id),
      unread: !!r.unread,
      summary: (r.title || (r.result && taskPreview(r.result)) || r.prompt).slice(0, 160),
    }))
  const runs = view.runs
    .filter((r) => r.thread === thread && ids.has(r.thread))
    .map((r) => ({
      id: r.id,
      created: r.created,
      started: r.started,
      finished: r.finished,
      phase: r.phase,
      revision: r.revision,
      title: r.title,
      prompt: r.prompt,
      result: r.result,
      unread: r.unread,
      attachments: r.imageSlots?.length ?? 0,
      speaker: r.speaker_name,
      round: r.round_id,
      activity: r.activity,
      held: r.queue_item === 2,
      resume: r.resume_at,
      question: questions.has(r.id),
      reviewable: reviewable(r),
      context: r.phase === 'approval' && reviewable(r) ? r.context : undefined,
      directions: r.directions?.map(({ prompt, status, priorReply }) => ({ prompt, status, priorReply })),
    }))
  return {
    mode: view.mode,
    intelligence: view.intelligence !== false,
    threads,
    alerts,
    runs,
    earlier: !!thread && view.earlier,
  }
}

export function mobileAPI(
  engine: Engine,
  authority: string,
  events: EventTarget,
  { devices, feed }: MobileHost,
) {
  const app = new Hono()
  let version: string = randomUUID()
  const listeners = new Set<() => void>()
  const wake = () => {
    version = randomUUID()
    for (const listener of listeners) listener()
  }
  const observe = (initial = false) => {
    if (devices.listening) devices.observe(feed(), engine.waitingQuestions(), initial)
  }
  observe(true)
  events.addEventListener('change', () => {
    wake()
    observe()
  })
  const machine = engine.mode === 'preview' ? 'Orbit Preview' : hostname()
  app.use('*', bodyLimit({ maxSize: 65536 }))
  app.use('*', async (c, next) => {
    if (c.req.method !== 'POST' || c.req.header('Content-Type')?.split(';')[0] !== 'application/json')
      return c.json({ error: 'json' }, 415)
    await next()
  })
  // The parent's origin / Access / Tailnet checks have already passed. A
  // device token is an additional requirement, never an alternate entrance.
  app.use('/admin/*', async (c, next) => {
    if (!allowOrigin(authority, c.req.raw.headers, undefined, true)) return c.json({ error: 'local' }, 403)
    await next()
  })
  app.post('/admin/list', (c) =>
    c.json({
      address: devices.address,
      devices: devices.list(),
      push: devices.pushReady,
      invitationExpiry: devices.invitationExpiry,
    }),
  )
  app.post('/admin/invite', (c) => {
    const link = devices.invite()
    return link ? c.json(link) : c.json({ error: 'unavailable' }, 409)
  })
  app.post('/admin/cancel', (c) => {
    devices.cancel()
    return c.json({ ok: true })
  })
  app.post('/admin/revoke', async (c) => {
    const parsed = z.strictObject({ id }).safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'input' }, 400)
    devices.revoke(parsed.data.id)
    wake()
    return c.json({ ok: true })
  })
  const session = new Hono()
  session.use('*', async (c, next) => {
    const host = c.req.header('Host')
    if (!devices.address || devices.address !== (host === authority ? 'http://' : 'https://') + host)
      return c.json({ error: 'route' }, 403)
    await next()
  })
  session.post('/pair', async (c) => {
    const parsed = pair.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'input' }, 400)
    const result = devices.pair(parsed.data.code, parsed.data.name)
    return result ? c.json({ ...result, machine }) : c.json({ error: 'invalid' }, 401)
  })
  const token = (header?: string) => header?.match(/^Bearer ([\w-]{43})$/)?.[1] ?? ''
  session.use('*', async (c, next) => {
    if (!devices.authorize(token(c.req.header('Authorization')))) return c.json({ error: 'revoked' }, 401)
    await next()
  })
  session.post('/state', async (c) => {
    const parsed = query.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'input' }, 400)
    const d = devices.authorize(token(c.req.header('Authorization')))
    if (!d) return c.json({ error: 'revoked' }, 401)
    const { limit, thread, focus } = parsed.data
    const snapshot = mobileView(engine.view(thread ? limit : 1, thread, focus), thread)
    return c.json({
      ...snapshot,
      version,
      machine,
      expires: d.expires,
      pushReady: devices.pushReady,
      push: !!d.push,
      completed: d.push?.completed ?? true,
    })
  })
  session.post('/visual', async (c) => {
    const parsed = visualRequest.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'input' }, 400)
    if (!devices.authorize(token(c.req.header('Authorization')))) return c.json({ error: 'revoked' }, 401)
    const png = engine.visual(parsed.data.run, parsed.data.source)
    return png ? c.json({ data: Buffer.from(png).toString('base64') }) : c.json({ error: 'unavailable' }, 404)
  })
  session.post('/watch', async (c) => {
    const parsed = watch.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'input' }, 400)
    const { run } = parsed.data
    const key = token(c.req.header('Authorization'))
    const signal = c.req.raw.signal
    if (parsed.data.version === version && !signal.aborted) {
      if (listeners.size >= 64) return c.json({ error: 'busy' }, 429)
      await new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer)
          listeners.delete(done)
          signal.removeEventListener('abort', done)
          resolve()
        }
        const timer = setTimeout(done, run ? 850 : 20000)
        listeners.add(done)
        signal.addEventListener('abort', done, { once: true })
      })
    }
    if (!devices.authorize(key)) return c.json({ error: 'revoked' }, 401)
    if (run && parsed.data.version === version && !signal.aborted) {
      const reader = engine.progress(run)?.getReader()
      if (reader) {
        try {
          const first = await reader.read()
          if (first.value)
            return c.json({
              version: parsed.data.version,
              progress: JSON.parse(new TextDecoder().decode(first.value)),
            })
        } finally {
          await reader.cancel().catch(() => {})
        }
      }
    }
    return c.json({ version })
  })
  session.post('/action', async (c) => {
    const input = command.safeParse(await c.req.json().catch(() => null))
    if (!input.success) return c.json({ error: 'input' }, 400)
    if (!devices.authorize(token(c.req.header('Authorization')))) return c.json({ error: 'revoked' }, 401)
    const action = input.data
    if (action.type === 'message.send') {
      if (action.images || action.nativeApp) return c.json({ error: 'host' }, 403)
      const target = engine.view(1).threads.find((t) => t.id === action.thread)
      if (
        !target ||
        target.archived ||
        target.paused ||
        (target.kind === 'room' && (!action.roomRevision || !action.recipients))
      )
        return c.json({ error: 'changed' }, 409)
    } else if (action.type === 'run.review' || action.type === 'run.read' || action.type === 'run.cancel') {
      const view = engine.view(1)
      const row = view.runs.find((r) => r.id === action.id)
      if (!row || !view.threads.some((t) => t.id === row.thread && !t.archived))
        return c.json({ error: 'changed' }, 409)
      if (action.type === 'run.review') {
        if (row.phase !== 'approval') return c.json({ error: 'changed' }, 409)
        if (!reviewable(row)) return c.json({ error: 'host' }, 403)
      }
      if (action.type === 'run.cancel' && !active(row.phase)) return c.json({ error: 'changed' }, 409)
      if (action.type === 'run.read' && (!row.unread || pending(row.phase)))
        return c.json({ error: 'changed' }, 409)
    } else return c.json({ error: 'host' }, 403)
    return c.json({ id: await engine.execute(action) })
  })
  session.post('/push', async (c) => {
    const input = z
      .strictObject({ registration: registration.nullable() })
      .safeParse(await c.req.json().catch(() => null))
    if (!input.success) return c.json({ error: 'input' }, 400)
    const d = devices.authorize(token(c.req.header('Authorization')))
    if (!d) return c.json({ error: 'revoked' }, 401)
    const before = devices.listening
    if (!devices.register(d.id, input.data.registration ?? undefined))
      return c.json({ error: 'provider' }, 409)
    if (!before) observe(true)
    wake()
    return c.json({ ok: true })
  })
  session.post('/test', async (c) => {
    const d = devices.authorize(token(c.req.header('Authorization')))!
    return (await devices.test(d.id)) ? c.json({ ok: true }) : c.json({ error: 'delivery' }, 409)
  })
  session.post('/disconnect', (c) => {
    devices.revoke(devices.authorize(token(c.req.header('Authorization')))!.id)
    wake()
    return c.json({ ok: true })
  })
  app.route('/v1', session)
  return app
}
