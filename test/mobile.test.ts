import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, linkSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { Workspace } from '../workspace.ts'
import { Engine } from '../server/engine.ts'
import { LiveTurn } from '../server/progress.ts'
import { createAPI } from '../server/api.ts'
import { MobileDevices } from '../server/mobile-devices.ts'
import { mobileView } from '../server/mobile.ts'
import { bucket, shortcuts, routeFor, inbox, conversations } from '../web/mobile/inbox.ts'
import { privateFile, notificationPayload, type PushProvider } from '../server/mobile-push.ts'
import type { BackgroundEvent } from '../server/background.ts'

function setup(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'orbit-mobile-'))
  const db = new Workspace(join(dir, 'orbit.sqlite'))
  const events = new EventTarget()
  const runtime = { start: async () => {}, close: async () => {} } as unknown as NonNullable<
    ConstructorParameters<typeof Engine>[2]
  >
  const engine = new Engine(db, dir, runtime, () => events.dispatchEvent(new Event('change')), true)
  t.after(async () => {
    await engine.close()
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const thread = db.execute({
    type: 'staff.add',
    name: 'Review',
    project: null,
    role: 'Review the release',
    icon: 'crew:0',
  })
  const local = '127.0.0.1:47821'
  const tail = { host: 'mac.home.ts.net:8447', login: 'owner@example.test' }
  const address = 'https://' + tail.host
  const devices = new MobileDevices(dir, address)
  const api = createAPI(
    engine,
    local,
    events,
    'dist',
    undefined,
    tail,
    undefined,
    undefined,
    undefined,
    undefined,
    { devices, feed: () => db.alertFeed() },
  )
  const admin = { host: local, origin: 'http://' + local }
  const phone = { host: tail.host, 'X-Forwarded-Proto': 'https', 'Tailscale-User-Login': tail.login }
  const send = (path: string, body: object = {}, token = '', headers: Record<string, string> = phone) =>
    api.request('/api/mobile/' + path, {
      method: 'POST',
      headers: {
        ...headers,
        'X-Orbit-Client': '1',
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + token,
      },
      body: JSON.stringify(body),
    })
  return { dir, devices, events, db, thread, send, admin, phone, address, runtime }
}

test('visual previews require a paired device, a visible conversation and a matching image in that turn', async (t) => {
  const { db, devices, thread, send } = setup(t)
  const { token } = devices.pair(devices.invite()!.code, 'iPhone')!
  const run = randomUUID()
  db.execute({ type: 'message.send', thread, request: run, prompt: 'Preview' })
  assert.equal(db.claim()?.id, run)
  db.running(run)
  const body = { run, source: { file: 'preview.png' } }
  const gallery = {
    type: 'gallery',
    title: 'Preview',
    scenes: [{ label: 'A', panels: [{ kind: 'image', file: 'preview.png', caption: 'A', alt: 'A' }] }],
  }
  const raster = Buffer.from('iVBORw0KGgo=', 'base64')
  db.finishVisual(
    run,
    '```orbit-ui\n' + JSON.stringify(gallery) + '\n```',
    new Map([['preview.png', raster]]),
  )
  assert.equal((await send('v1/visual', body)).status, 401)
  assert.equal((await send('v1/visual', { ...body, source: { file: 'other.png' } }, token)).status, 404)
  assert.deepEqual(await (await send('v1/visual', body, token)).json(), { data: raster.toString('base64') })
  db.execute({ type: 'settings.intelligence', enabled: false })
  assert.equal((await send('v1/visual', body, token)).status, 404)
})

test('mobile pairing is local-issued, origin checked, single-use, bound to the approved HTTPS route and revocable', async (t) => {
  const { dir, send, admin, phone, address } = setup(t)
  assert.equal((await send('admin/invite')).status, 403)
  assert.equal((await send('admin/invite', {}, '', { host: admin.host })).status, 403)
  assert.equal((await send('admin/invite', {}, '', { ...admin, origin: 'https://example.test' })).status, 403)
  const link = (await (await send('admin/invite', {}, '', admin)).json()) as { address: string; code: string }
  assert.equal(link.address, address)
  assert.ok(
    ((await (await send('admin/list', {}, '', admin)).json()) as { invitationExpiry?: number })
      .invitationExpiry,
  )
  const payload = { code: link.code, name: 'iPhone' }
  assert.equal((await send('v1/pair', payload, '', admin)).status, 403)
  assert.equal(
    (await send('v1/pair', payload, '', { ...phone, 'Tailscale-User-Login': 'other' })).status,
    403,
  )
  const [first, second] = await Promise.all([send('v1/pair', payload), send('v1/pair', payload)])
  assert.deepEqual([first.status, second.status].sort(), [200, 401])
  const { token, id } = (await (first.ok ? first : second).json()) as { token: string; id: string }
  assert.equal(
    ((await (await send('admin/list', {}, '', admin)).json()) as { invitationExpiry?: number })
      .invitationExpiry,
    undefined,
  )
  const file = join(dir, 'mobile-devices.json')
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600)
  assert.equal(readFileSync(file, 'utf8').includes(token), false)
  assert.equal(new MobileDevices(dir, address).authorize(token)?.id, id)
  assert.equal(new MobileDevices(dir, 'https://other.home.ts.net').authorize(token), undefined)
  assert.equal((await send('v1/state', {}, token, admin)).status, 403)
  assert.equal((await send('v1/state')).status, 401)
  const state = (await (await send('v1/state', {}, token)).json()) as { version: string }
  assert.ok(state.version)
  const waiting = send('v1/watch', { version: state.version }, token)
  assert.ok((await send('admin/revoke', { id }, '', admin)).ok)
  assert.equal((await waiting).status, 401)
  assert.equal((await send('v1/state', {}, token)).status, 401)
  assert.equal(new MobileDevices(dir, address).authorize(token), undefined)
})

test('mobile watch reads one public progress frame, hides reasoning and wakes on a state change', async (t) => {
  const { runtime, devices, events, send } = setup(t)
  const { token } = devices.pair(devices.invite()!.code, 'iPhone')!
  const { version } = (await (await send('v1/state', {}, token)).json()) as { version: string }
  const run = randomUUID()
  const turn = new LiveTurn(run)
  runtime.progress = (id) => (id === run ? turn.stream() : undefined)
  turn.accept({
    type: 'message_update',
    assistantMessageEvent: { type: 'thinking_delta', delta: 'private reasoning' },
  })
  turn.accept({
    type: 'message_update',
    assistantMessageEvent: { type: 'text_delta', delta: '[작업 목록]\n- [x] 읽기\n- [ ] 검토' },
  })
  turn.accept({ type: 'tool_execution_start', toolName: 'read', toolCallId: 'private identifier' })
  const frame = (await (await send('v1/watch', { version, run }, token)).json()) as {
    version: string
    progress: ReturnType<typeof turn.current>
  }
  assert.equal(frame.version, version)
  assert.equal(frame.progress.actions, 1)
  assert.equal(frame.progress.tool, 'read')
  assert.equal(frame.progress.tasks?.length, 2)
  assert.ok(!JSON.stringify(frame).includes('private'))
  turn.close()
  events.dispatchEvent(new Event('change'))
  const update = (await (await send('v1/watch', { version, run }, token)).json()) as { version: string }
  assert.notEqual(update.version, version)
  assert.ok(!('progress' in update))
})

test('pairing expiry, cancellation, replacement and guess budget', (t) => {
  const { devices } = setup(t)
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const a = devices.invite()!
  t.mock.timers.tick(300001)
  assert.equal(devices.pair(a.code, 'iPhone'), undefined)
  const b = devices.invite()!
  devices.cancel()
  assert.equal(devices.pair(b.code, 'iPhone'), undefined)
  const c = devices.invite()!
  for (let i = 0; i < 6; i++) assert.equal(devices.pair('invalid', 'iPhone'), undefined)
  assert.equal(devices.pair(c.code, 'iPad'), undefined)
  const valid = devices.invite()!
  const { token } = devices.pair(valid.code, 'iPad')!
  t.mock.timers.tick(91 * 86400000)
  assert.equal(devices.authorize(token), undefined)
})

test('mobile actions use host idempotency and revision checks, never unrestricted commands or host-only prompts', async (t) => {
  const { db, thread, devices, send } = setup(t)
  const { token } = devices.pair(devices.invite()!.code, 'iPhone')!
  const request = randomUUID()
  const msg = { type: 'message.send', thread, request, prompt: 'Review the release' }
  const action = (body: object) => send('v1/action', body, token)
  assert.equal((await action({ ...msg, nativeApp: 'Terminal' })).status, 403)
  assert.equal((await action({ type: 'session.add', name: 'Extra' })).status, 403)
  assert.equal((await action(msg)).status, 200)
  assert.equal((await action(msg)).status, 200)
  assert.equal(db.view('preview').runs.length, 1)
  const state = (await (await send('v1/state', { thread }, token)).json()) as { runs: { id: string }[] }
  assert.equal(state.runs[0].id, request)
  assert.ok(!('policy' in state) && !('projects' in state) && !('questions' in state))
  const automation = db.execute({
    type: 'automation.save',
    name: 'Daily',
    thread,
    prompt: 'Check',
    schedule: { kind: 'weekdays', at: '12:00' },
    approval: true,
  })
  const id = db.execute({ type: 'automation.run', id: automation, request: randomUUID() })
  const decision = { type: 'run.review', id, decision: 'approve', revision: db.run(id).revision }
  assert.equal((await action({ ...decision, revision: randomUUID() })).status, 409)
  assert.equal((await action({ type: 'run.cancel', id })).status, 409)
  assert.equal((await action({ type: 'run.read', id })).status, 409)
  assert.equal((await action(decision)).status, 200)
  assert.equal((await action(decision)).status, 409)
  assert.equal(db.run(id).phase, 'queued')
})

test('private APNs notifications omit content, skip history, deduplicate, respect choices and remove invalid tokens', async (t) => {
  const { dir, address, thread } = setup(t)
  const sent: string[] = []
  let expired = false
  const provider: PushProvider = {
    topic: 'test.mobile',
    environment: 'development',
    async send(token, notice) {
      sent.push(notificationPayload(notice.device, notice))
      return expired ? 'expired' : 'accepted'
    },
  }
  const devices = new MobileDevices(dir, address, provider)
  const { id } = devices.pair(devices.invite()!.code, 'iPhone')!
  const registration = {
    topic: provider.topic,
    environment: provider.environment,
    token: 'ab'.repeat(32),
    completed: false,
  }
  assert.equal(devices.register(id, { ...registration, topic: 'other' }), false)
  assert.equal(devices.register(id, registration), true)
  const row: BackgroundEvent = {
    id: randomUUID(),
    thread,
    phase: 'approval',
    automation: null,
    project: 'PRIVATE',
  }
  devices.observe([row], [])
  devices.observe([row], [])
  devices.observe([{ ...row, phase: 'done' }], [])
  assert.equal(sent.length, 0)
  devices.observe([{ ...row, phase: 'failed' }], [])
  devices.observe([{ ...row, phase: 'failed' }], [])
  assert.equal(sent.length, 1)
  const note = JSON.parse(sent[0])
  assert.equal(note.aps.alert['loc-key'], 'orbit.error')
  assert.deepEqual(Object.keys(note).sort(), ['aps', 'device', 'run', 'thread'])
  assert.ok(!sent[0].includes('PRIVATE') && !sent[0].includes(registration.token))
  assert.equal(await devices.test(id), true)
  assert.equal(await devices.test(id), false)
  expired = true
  devices.observe([], [{ id: randomUUID(), thread, run: row.id }])
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(devices.listening, false)
  assert.equal(sent.length, 3)
})

test('mobile room addressing is explicit, bound to membership and never falls back to fan-out', async (t) => {
  const { db, thread, send, devices } = setup(t)
  const second = db.execute({ type: 'staff.add', project: null, name: 'Design', role: 'Check the icons' })
  const room = db.execute({ type: 'room.add', name: 'Release review', members: [thread, second] })
  const { token } = devices.pair(devices.invite()!.code, 'iPhone')!
  const msg = { type: 'message.send', thread: room, prompt: '@Review Check', request: randomUUID() }
  const submit = (change: object) => send('v1/action', { ...msg, ...change }, token)
  const roomRevision = db.target(room).roomRevision!
  assert.equal((await submit({})).status, 409)
  assert.equal((await submit({ roomRevision, recipients: [second] })).status, 409)
  assert.equal((await submit({ roomRevision: randomUUID(), recipients: [thread] })).status, 409)
  assert.equal(db.view('preview').runs.length, 0)
  assert.equal((await submit({ roomRevision, recipients: [thread] })).status, 200)
  assert.equal(db.view('preview').runs.length, 1)
  db.execute({ type: 'thread.pause', id: second, paused: true })
  assert.equal((await submit({ thread: second, request: randomUUID(), prompt: 'Paused' })).status, 409)
})

test('phone navigation keeps work ahead of recent chats, searches roles, and scopes notification IDs', (t) => {
  const { db, thread } = setup(t)
  const other = db.execute({ type: 'staff.add', project: null, name: 'Other', role: 'Draw icons' })
  const state = mobileView(db.view('preview'))
  const item = {
    id: randomUUID(),
    thread,
    phase: 'done' as const,
    question: false,
    unread: true,
    summary: 'Done',
    created: 1,
  }
  const alerts = inbox([
    item,
    { ...item, phase: 'running', unread: false },
    { ...item, phase: 'failed' },
    { ...item, phase: 'running', question: true },
  ])
  assert.deepEqual(alerts.map(bucket), [0, 1, 2, 3])
  assert.equal(shortcuts({ ...state, alerts }, [thread, other])[0].id, other)
  assert.ok(shortcuts({ ...state, alerts }, []).every((t) => t.id !== thread))
  assert.deepEqual(
    conversations(state.threads, [thread], ' ICONS ').map((t) => t.id),
    [other],
  )
  const notice = { device: randomUUID(), thread, run: item.id }
  assert.deepEqual(routeFor(notice.device, notice), { thread, focus: item.id })
  assert.equal(routeFor(randomUUID(), notice), undefined)
  assert.equal(routeFor(notice.device, { device: notice.device }), undefined)
})

test('mobile files reject multiply linked, public or oversized material; only 16 devices are retained', (t) => {
  const { dir, devices } = setup(t)
  const file = join(dir, 'private')
  writeFileSync(file, 'private', { mode: 0o600 })
  assert.equal(privateFile(file), 'private')
  if (process.platform !== 'win32') {
    chmodSync(file, 0o644)
    assert.throws(() => privateFile(file))
    chmodSync(file, 0o600)
  }
  const second = join(dir, 'second')
  linkSync(file, second)
  assert.throws(() => privateFile(file))
  rmSync(second)
  writeFileSync(file, 'x'.repeat(65537))
  assert.throws(() => privateFile(file))
  for (let i = 0; i < 16; i++) assert.ok(devices.pair(devices.invite()!.code, 'iPad'))
  assert.equal(devices.invite(), undefined)
  devices.revoke(devices.list()[0].id)
  assert.ok(devices.invite())
})

test('subsequent APNs registration moves the token, and revocation cuts off future delivery', (t) => {
  const { dir, address, thread } = setup(t)
  const seen: string[] = []
  const provider: PushProvider = {
    environment: 'production',
    topic: 'app.test',
    async send(_, notice) {
      seen.push(notice.device)
      return 'accepted'
    },
  }
  const devices = new MobileDevices(dir, address, provider)
  const first = devices.pair(devices.invite()!.code, 'iPhone')!
  const second = devices.pair(devices.invite()!.code, 'iPhone')!
  const registration = {
    topic: provider.topic,
    environment: provider.environment,
    token: 'bc'.repeat(32),
    completed: true,
  }
  assert.equal(devices.register(first.id, registration), true)
  assert.equal(devices.register(second.id, registration), true)
  assert.equal(devices.authorize(first.token)?.push, undefined)
  devices.observe([], [], true)
  const done: BackgroundEvent = { id: randomUUID(), thread, phase: 'done', automation: null, project: null }
  devices.observe([done], [])
  devices.observe([done], [])
  assert.deepEqual(seen, [second.id])
  devices.revoke(second.id)
  devices.observe([{ ...done, id: randomUUID() }], [])
  assert.deepEqual(seen, [second.id])
})
