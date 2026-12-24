import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, realpathSync, rmSync, writeFileSync, mkdirSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Workspace } from '../workspace.ts'
import { Engine } from '../server/engine.ts'
import { legacyRole, parseOffers } from '../plugins/bots/offers.ts'
import { catalogFrom, usageReset, sessionStats } from '../server/pi-catalog.ts'
import extension from '../server/pi-meter.ts'
import { importedStyles, parseStyle } from '../server/terminal-style.ts'
import { parseWidget } from '../shared/intelligence.ts'
import { command } from '../shared/model.ts'
import { LiveTurn } from '../server/progress.ts'
import type { AgentRuntime } from '../server/runtime.ts'
const fixture = (t: TestContext) => {
  const path = realpathSync(mkdtempSync(join(tmpdir(), 'orbit-04-')))
  t.after(() => rmSync(path, { recursive: true, force: true }))
  return { path, open: () => new Workspace(join(path, 'db')) }
}
const assistant = {
  type: 'staff.add',
  name: '업무 비서',
  role: legacyRole,
  project: null,
  icon: 'crew:0',
} as const
const batch = [
  { name: '시장 조사', role: '근거를 확인합니다.', project: null },
  { name: '교정', role: '문장을 다듬습니다.', project: null },
]
const fenced = (data: unknown) => '팀 제안\n\n```orbit-bots\n' + JSON.stringify(data) + '\n```'
const queue = (db: Workspace, thread: string, prompt = '봇을 만들어 줘') =>
  db.execute({ type: 'message.send', request: randomUUID(), thread, prompt })
function turn(db: Workspace, thread: string, text: string) {
  const id = queue(db, thread)
  assert.equal(db.claim()?.id, id)
  db.running(id)
  db.finish(id, 'done', text)
  return id
}

test('one permanent main: new database, legacy default adoption, manual bot preservation and restart', (t) => {
  const { open } = fixture(t)
  let db = open()
  const id = db.ensureMain()
  assert.equal(db.ensureMain(), id)
  assert.equal(db.target(id).name, '오빗')
  assert.throws(() => db.execute({ type: 'staff.archive', id, archived: true }), /메인/)
  db.execute({ type: 'staff.edit', id, name: 'Lead', role: 'Coordinate' })
  db.close()
  db = open()
  assert.equal(db.ensureMain(), id)
  assert.equal(db.view('pi').threads[0].name, 'Lead')
  db.close()
  for (const adopt of [true, false]) {
    const old = new Workspace(':memory:')
    const existing = old.execute({ ...assistant, role: adopt ? legacyRole : '다른 역할' })
    old.bind(existing, 'session')
    assert.equal(old.ensureMain() === existing, adopt)
    assert.equal(old.target(existing).session, 'session')
    assert.equal(old.target(existing).name, adopt ? '오빗' : '업무 비서')
    assert.equal(old.view('pi').threads.filter((t) => t.main).length, 1)
    assert.ok(old.view('pi').threads[0].main)
    old.close()
  }
})
test('a main-bot answer creates persistent review cards, not bots; edits and duplicate clicks are atomic', (t) => {
  const { open } = fixture(t)
  let db = open()
  const main = db.ensureMain()
  const id = turn(db, main, fenced(batch))
  assert.equal(db.finish(id, 'done', fenced(batch)), 0)
  const view = db.view('pi')
  assert.equal(view.threads.length, 1)
  assert.equal(view.runs[0].result, '팀 제안')
  const [first, second] = view.runs[0].offers!
  assert.notEqual(first.icon, second.icon)
  assert.equal(view.runs[0].offers?.length, 2)
  turn(db, main, 'another')
  db.close()
  db = open()
  assert.equal(db.view('pi', 1).runs.length, 2)
  const child = db.execute({ type: 'offer.accept', id: first.id })
  assert.throws(() => db.execute({ type: 'offer.accept', id: first.id }), /이미/)
  assert.throws(() => db.execute({ type: 'offer.dismiss', id: first.id }), /이미/)
  assert.throws(
    () => db.execute({ type: 'offer.accept', id: second.id, edit: { ...batch[1], name: first.name } }),
    /UNIQUE/,
  )
  const edited = db.execute({
    type: 'offer.accept',
    id: second.id,
    edit: { ...batch[1], name: '문장 편집', icon: 'crew:5' },
  })
  assert.equal(db.target(edited).name, '문장 편집')
  assert.equal(db.target(child).role, first.role)
  assert.equal(db.target(child).icon, first.icon)
  assert.equal(db.target(child).session, null)
  assert.equal(db.view('pi', 1).runs.length, 1)
  assert.equal(db.view('pi').runs[0].offers?.[1].bot, edited)
  db.close()
})
test('no bot offers from subordinates, arbitrary fields, fabricated projects, or ordinary Markdown', () => {
  const db = new Workspace(':memory:')
  const main = db.ensureMain()
  const bot = db.execute(assistant)
  turn(db, bot, fenced(batch))
  turn(db, main, fenced([{ ...batch[0], project: 'missing' }]))
  assert.equal(
    db.view('pi').runs.some((r) => r.offers),
    false,
  )
  for (const text of [
    fenced([{ ...batch[0], command: 'direct' }]),
    fenced([batch[0], batch[0]]),
    fenced(new Array(7).fill(batch[0])),
    fenced(batch) + 'extra',
    fenced(batch).replace('orbit-bots', 'json'),
  ])
    assert.equal(parseOffers(text), undefined)
  const live = new LiveTurn('id')
  live.accept({ type: 'message_update', assistantMessageEvent: { type: 'text_delta', delta: fenced(batch) } })
  assert.equal(live.current().text.trim(), '팀 제안')
  live.close()
  turn(db, main, fenced([batch[0]]))
  const proposal = db.view('pi').runs.at(-1)!.offers![0]
  db.execute({ type: 'offer.dismiss', id: proposal.id })
  assert.throws(() => db.execute({ type: 'offer.accept', id: proposal.id }))
  assert.equal(db.view('pi').threads.length, 2)
  db.close()
})
test('bots get automatic artwork, projects can have no artwork and model choice is captured at enqueue', (t) => {
  const { open, path } = fixture(t)
  const db = open()
  const main = db.ensureMain()
  const other = db.execute({ type: 'staff.add', name: '리서처', role: '자료 조사', project: null })
  assert.notEqual(db.target(other).icon, db.target(main).icon)
  db.execute({ type: 'project.add', id: 'Game', folder: path, group: null, packs: [] })
  assert.equal(db.project('Game').icon, null) // No artwork: the client renders the project's initials.
  const session = db.execute({ type: 'session.add', name: '메모', project: null })
  assert.notEqual(session, main)
  assert.equal(db.target(session).main, 0)
  db.execute({ type: 'model.pick', id: session, model: 'example/model' })
  const first = queue(db, session)
  db.execute({ type: 'model.pick', id: session, model: null })
  assert.equal(db.run(first).model, 'example/model')
  assert.equal(db.target(session).model, null)
  assert.equal(db.target(main).model, null)
  assert.equal(command.safeParse({ type: 'model.pick', id: session, model: '-bad' }).success, false)
  db.close()
})
test('account limits: the Pi extension emits only numeric windows, not unrelated provider data', () => {
  const hooks = new Map<string, Function>()
  const sent: unknown[][] = []
  extension(
    {
      on: (name: string, fn: Function) => {
        hooks.set(name, fn)
      },
    },
    (windows) => sent.push(windows),
  )
  const ctx = { model: { provider: 'openai-codex' } }
  hooks.get('after_provider_response')!(
    {
      headers: {
        'x-codex-primary-used-percent': '42.5',
        'x-codex-primary-window-minutes': '300',
        'x-codex-primary-reset-at': '1000',
        unrelated: 'omit',
      },
    },
    ctx,
  )
  hooks.get('provider_stream_event')!(
    {
      provider: 'openai-codex',
      data: {
        type: 'codex.rate_limits',
        rate_limits: {
          secondary: { used_percent: 54, window_minutes: 10080, reset_at: 2000, other: 'omit' },
        },
      },
    },
    ctx,
  )
  hooks.get('provider_stream_event')!(
    { provider: 'other', data: { type: 'codex.rate_limits', rate_limits: {} } },
    ctx,
  )
  assert.deepEqual(sent, [
    [{ minutes: 300, used: 42.5, resetAt: 1000000 }],
    [{ minutes: 10080, used: 54, resetAt: 2000000 }],
  ])
  const raw = {
    models: [{ provider: 'local', id: 'm', name: 'Model', headers: { private: 'omit' } }],
    commands: [
      { name: 'danger', source: 'extension' },
      { name: 'skill:test', source: 'skill', path: 'omit' },
    ],
  }
  const catalog = catalogFrom(raw)
  assert.equal(JSON.stringify(catalog).includes('omit'), false)
  assert.deepEqual(
    catalog.commands.map((c) => c.name),
    ['skill:test'],
  )
  assert.equal(
    sessionStats('provider/m', { tokens: { total: 300 }, contextUsage: { tokens: null } })?.context,
    null,
  )
})
test('precise Pi usage errors only: no continuation from generic failures or missing reset', () => {
  const known = 'You have hit your ChatGPT usage limit (pro plan).'
  assert.equal(usageReset(known + ' Try again in ~4 min.', [], 1000), 301000)
  assert.equal(usageReset(known, [{ used: 100, minutes: 300, resetAt: 5000 }], 1000), 35000)
  for (const m of [
    undefined,
    '429',
    'invalid login',
    'unknown outcome',
    known,
    'quota exceeded. Try again in ~4 min.',
    'prefix ' + known + ' Try again in ~4 min.',
  ])
    assert.equal(usageReset(m, [], 1000), undefined)
})
test('opt-in continuation survives restart, blocks later turns and never resubmits original work', async (t) => {
  const { path, open } = fixture(t)
  let db = open()
  const thread = db.ensureMain()
  const id = queue(db, thread, 'unique-action-934')
  const reset = Date.now() + 3600000
  const sends: string[] = []
  const runtime: AgentRuntime = {
    catalog: async () => ({ models: [], commands: [], thinking: '', defaultModel: 'test/model' }),
    open: async () => 'pi:' + randomUUID(),
    send: async (session, req, text) => {
      assert.equal(session, db.target(thread).session)
      assert.equal(req, id)
      sends.push(text)
    },
    read: async () =>
      sends.length === 1
        ? { state: 'idle', answers: [], failure: 'limit', reset }
        : { state: 'idle', answers: [{ requestId: id, text: 'continued' }] },
    stop: async () => true,
  }
  db.execute({ type: 'settings.continue', enabled: true })
  let engine = new Engine(db, path, runtime)
  engine.tick()
  await engine.settle()
  engine.tick()
  await engine.settle()
  assert.equal(db.run(id).resume_at, reset)
  const second = queue(db, thread, 'later')
  await engine.close()
  db.close()
  db = open()
  engine = new Engine(db, path, runtime)
  engine.tick(reset - 1)
  await engine.settle()
  assert.equal(sends.length, 1)
  engine.tick(reset)
  await engine.settle()
  assert.equal(sends.length, 2)
  assert.match(sends[1], /사용 한도 복구/)
  assert.ok(!sends[1].includes('unique-action-934'))
  engine.tick(reset + 1)
  await engine.settle()
  assert.equal(db.run(id).result, 'continued')
  assert.equal(db.run(second).phase, 'queued')
  await engine.close()
  db.close()
})
test('continuations require opt-in, expire when stale and cancel when disabled', () => {
  const db = new Workspace(':memory:')
  const thread = db.ensureMain()
  const id = queue(db, thread)
  db.claim()
  db.running(id)
  const now = Date.now()
  assert.equal(db.waitForLimit(id, now + 60000), false)
  db.execute({ type: 'settings.continue', enabled: true })
  assert.equal(db.waitForLimit(id, now + 60000), true)
  const defer = { type: 'queue.defer', id, reset: now + 60000 } as const
  db.execute(defer)
  assert.equal(db.run(id).resume_at, now + 16 * 60000)
  assert.throws(() => db.execute(defer))
  db.execute({ type: 'settings.continue', enabled: false })
  assert.throws(() => db.execute({ ...defer, reset: now + 16 * 60000 }))
  assert.equal(db.run(id).phase, 'cancelled')
  db.execute({ type: 'settings.continue', enabled: true })
  const stale = queue(db, thread)
  db.claim()
  db.running(stale)
  db.waitForLimit(stale, now + 60000)
  db.expireWaits(now + 2 * 86400000)
  assert.equal(db.run(stale).phase, 'failed')
  db.close()
})
test('continuation pins the actual model and stops after three attempts; automation and native runs stay excluded', () => {
  const db = new Workspace(':memory:')
  const thread = db.ensureMain()
  db.execute({ type: 'settings.continue', enabled: true })
  const id = queue(db, thread)
  const now = Date.now()
  for (let attempt = 0; attempt <= 3; attempt++) {
    const time = now + attempt * 60000
    assert.equal(db.claim(time)?.id, id)
    db.running(id)
    assert.equal(
      db.waitForLimit(id, time + 60000, time, attempt ? 'other/model' : 'test/original'),
      attempt < 3,
    )
    assert.equal(db.run(id).model, 'test/original')
  }
  assert.equal(db.run(id).attempts, 3)
  db.finish(id, 'failed', 'limit')
  const automation = db.execute({
    type: 'automation.save',
    thread,
    name: 'status',
    prompt: 'status',
    approval: false,
    schedule: { kind: 'daily', at: '18:00' },
  })
  const job = db.execute({ type: 'automation.run', id: automation, request: randomUUID() })
  const native = db.execute({
    type: 'message.send',
    thread,
    prompt: 'read',
    nativeApp: 'Notes',
    request: randomUUID(),
  })
  db.execute({ type: 'run.review', id: native, revision: db.run(native).revision, decision: 'approve' })
  for (const request of [job, native]) {
    assert.equal(db.claim()?.id, request)
    db.running(request)
    assert.equal(db.waitForLimit(request, now + 60000, now), false)
    db.finish(request, 'failed', 'limit')
  }
  db.close()
})
test('appearance import only projects whitelisted terminal fields and skips linked profiles', async (t) => {
  const { path } = fixture(t)
  const folder = join(path, '.config/ghostty')
  mkdirSync(folder, { recursive: true })
  writeFileSync(
    join(folder, 'config'),
    'font-family = Test Mono\nfont-size = 16\ntheme = Night\ncommand = ignored\nenv = ignored\nconfig-file = ignored',
  )
  writeFileSync(join(path, 'Night'), 'background = #101010')
  assert.deepEqual(await importedStyles(path, path), [
    { source: 'Ghostty', theme: 'Night', style: { font: 'Test Mono', size: 16, background: '#101010' } },
  ])
  assert.equal(parseStyle('theme = ../../outside').theme, '')
  assert.deepEqual(parseStyle('cursor_shape beam\nscrollback_lines 4000', true).style, {
    shape: 'bar',
    scrollback: 4000,
  })
  symlinkSync(join(path, 'Night'), join(folder, 'config.ghostty'))
  assert.deepEqual((await importedStyles(path, folder))[0].style, { font: 'Test Mono', size: 16 })
})
test('Intelligence UI accepts only a fixed component catalog and bounded values', () => {
  for (const spec of [
    { type: 'estimate', price: 50, max: 100, quantity: '개', unit: '원' },
    { type: 'choice', items: ['one', 'two'] },
    { type: 'checklist', items: ['one', 'two'] },
    {
      type: 'chart',
      points: [
        { label: 'a', value: 2 },
        { label: 'b', value: 1 },
      ],
    },
    {
      type: 'compare',
      options: [
        { label: 'a', summary: 'a' },
        { label: 'b', summary: 'b' },
      ],
    },
  ]) {
    const valid = { title: 'example', ...spec }
    assert.ok(parseWidget(JSON.stringify(valid)))
    assert.equal(parseWidget(JSON.stringify({ ...valid, onClick: 'submit' })), undefined)
  }
  for (const raw of ['<script>', '{}', '{"type":"html"}', 'x'.repeat(11000)])
    assert.equal(parseWidget(raw), undefined)
})

test('locale names only the default bot and never overwrites later edits', () => {
  const db = new Workspace(':memory:')
  try {
    const main = db.ensureMain('en-US')
    assert.equal(db.target(main).name, 'Orbit')
    db.execute({ type: 'staff.edit', id: main, name: '업무 비서', role: legacyRole })
    assert.equal(db.ensureMain('ko'), main)
    assert.equal(db.target(main).name, '업무 비서')
  } finally {
    db.close()
  }
})
