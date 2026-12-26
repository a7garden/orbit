import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync, linkSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  parseWidget,
  visualCatalog,
  visualDescription,
  visualSources,
  widgetGuide,
} from '../shared/intelligence.ts'
import { visualRequest } from '../shared/visual.ts'
import { compilePlugins, type Plugin } from '../shared/plugin-host.ts'
import { captureVisuals, declaredImages } from '../server/visuals.ts'
import { LiveTurn } from '../server/progress.ts'
import { createAPI } from '../server/api.ts'
import { Engine } from '../server/engine.ts'
import { Workspace } from '../workspace.ts'

const png =
  'iVBORw0KGgoAAAANSUhEUgAAAGAAAABgAQAAAADK40qVAAAAHklEQVR4nGP8z4AATEhshlEOwyiHYZQzGgYQMDQ5ALNbAb8tf01jAAAAAElFTkSuQmCC'
const file = { kind: 'image', caption: 'Preview', alt: 'Calendar', file: 'day.png' }
const data = (panel: object) => ({
  type: 'gallery',
  title: 'Concept',
  scenes: [{ label: 'Plan', panels: [panel] }],
})
const fence = (panel: object) => '```orbit-ui\n' + JSON.stringify(data(panel)) + '\n```'

test('every registered visual has a usable example, a readable fallback and a strict contract', () => {
  const examples = widgetGuide.split('\n').map(parseWidget).filter(Boolean)
  assert.deepEqual(examples.map((v) => v!.type).sort(), visualCatalog.map((c) => c.id).sort())
  for (const spec of examples) {
    assert.ok(visualDescription(spec!).length)
    assert.equal(parseWidget(JSON.stringify({ ...spec, html: '<script/>' })), undefined)
  }
  assert.deepEqual(visualSources(parseWidget(JSON.stringify(data(file)))!), [{ file: 'day.png' }])
  for (const panel of [
    { ...file, url: 'https://example.test' },
    { ...file, attachment: 2 },
    { kind: 'mockup', heading: 'x', caption: 'x', action: { url: 'open' } },
    ...[
      '../x.png',
      'x\\y.png',
      '/etc/a.png',
      'file:x.png',
      'a.svg',
      'NUL.png',
      'data:image/png',
      'a.png?x',
      'a.jpg.exe',
    ].map((name) => ({ ...file, file: name })),
  ])
    assert.equal(parseWidget(JSON.stringify(data(panel))), undefined)
  const scene = data(file).scenes[0]
  for (const scenes of [
    [],
    [scene, scene],
    [{ ...scene, panels: Array(4).fill(file) }],
    Array.from({ length: 9 }, (_, i) => ({ ...scene, label: String(i) })),
  ])
    assert.equal(parseWidget(JSON.stringify({ ...data(file), scenes })), undefined)
  assert.equal(parseWidget(' '.repeat(10001) + JSON.stringify(data(file))), undefined)
})

test('streaming hides unfinished visual payloads and snapshots ignore quoted and nested examples', () => {
  for (const start of ['```orbit-ui', '~~~~ orbit-ui', '````   orbit-ui']) {
    const turn = new LiveTurn('x')
    for (const delta of ['Before\n', start, '\n{"private":true}'])
      turn.accept({ type: 'message_update', assistantMessageEvent: { type: 'text_delta', delta } })
    assert.equal(turn.current().text.trim(), 'Before')
    turn.close()
  }
  assert.deepEqual(declaredImages('> ' + fence(file).replaceAll('\n', '\n> ')), [])
  assert.deepEqual(declaredImages('````md\n' + fence(file) + '\n````'), [])
  assert.deepEqual(declaredImages(fence(file)), [{ file: 'day.png' }])
  assert.deepEqual(declaredImages((fence(file) + '\n').repeat(9)), [])
})

test('manifest validation rejects unknown slots, typos, unexpected authority and duplicate owners', () => {
  const visual = { id: 'demo', contributes: [{ slot: 'visual', id: 'score', title: 'Score' }] } as const
  for (const value of [
    { ...visual, require: ['threads'] },
    { ...visual, requires: ['threads', 'threads'] },
    ...[
      { slot: 'widget', id: 'shape' },
      { slot: 'panel', id: 'x', title: 'X', requires: 'network' },
      { ...visual.contributes[0], access: 'edit' },
      { slot: 'tool', id: 'orbit_pages', access: 'edit' },
    ].map((c) => ({ id: 'demo', contributes: [c] })),
  ])
    assert.throws(() => compilePlugins([value as unknown as Plugin]), /Invalid plugin manifest/)
  assert.throws(() => compilePlugins([visual, { ...visual, id: 'other' }]), /visual:score/)
})

test('only a live, tool-authorized dispatch imports a newly produced visual alongside the final answer', async (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'orbit-visual-runtime-')))
  const db = new Workspace(join(root, 'db.sqlite'))
  const thread = db.ensureMain()
  let sent = '',
    id = ''
  const engine = new Engine(db, root, {
    catalog: async () => ({ models: [], commands: [], thinking: '', defaultModel: 'test/model' }),
    open: async () => 'pi:' + crypto.randomUUID(),
    send: async (_session, request, prompt, folder) => {
      sent = prompt
      id = request
      const dir = join(folder, '.orbit-visuals', request)
      mkdirSync(dir, { recursive: true })
      writeFileSync(join(dir, file.file), Buffer.from(png, 'base64'))
    },
    read: async () => ({ state: 'idle', answers: [{ requestId: id, text: fence(file) }] }),
    stop: async () => true,
  })
  t.after(async () => {
    await engine.close()
    db.close()
    rmSync(root, { recursive: true, force: true })
  })
  for (const enabled of [true, false]) {
    db.execute({ type: 'settings.intelligence', enabled })
    const run = crypto.randomUUID()
    db.execute({ type: 'message.send', thread, request: run, prompt: 'preview' })
    engine.tick()
    await engine.settle()
    assert.equal(sent.includes('.orbit-visuals/' + run + '/'), enabled)
    engine.tick()
    await engine.settle()
    assert.equal(db.run(run).phase, 'done')
    assert.equal(!!db.visualImage(run, file.file), enabled)
  }
})

test('only finalized, run-bound rasters are served; playback never reopens a work folder', async (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'orbit-visual-')))
  const db = new Workspace(join(root, 'db.sqlite'))
  const engine = new Engine(db, root)
  t.after(async () => {
    await engine.close()
    db.close()
    rmSync(root, { recursive: true, force: true })
  })
  const thread = db.ensureMain(),
    run = crypto.randomUUID()
  db.execute({ type: 'message.send', thread, request: run, prompt: 'preview' })
  assert.equal(db.claim()?.id, run)
  db.running(run)
  const dir = join(root, '.orbit-visuals', run)
  mkdirSync(dir, { recursive: true })
  const bytes = Buffer.from(png, 'base64')
  writeFileSync(join(dir, file.file), bytes)
  writeFileSync(join(dir, 'fake.png'), '<svg/>')
  writeFileSync(join(root, 'source.png'), bytes)
  linkSync(join(root, 'source.png'), join(dir, 'copy.png'))
  symlinkSync(join(root, 'source.png'), join(dir, 'sym.png'))
  const files = await captureVisuals(
    root,
    run,
    ['copy.png', 'sym.png', 'fake.png', 'day.png', '../../source.png'].map((file) => ({ file })),
  )
  assert.deepEqual([...files.keys()], ['day.png'])
  const next = crypto.randomUUID()
  symlinkSync(dir, join(root, '.orbit-visuals', next), 'dir')
  assert.equal((await captureVisuals(root, next, [{ file: file.file }])).size, 0)
  const host = '127.0.0.1:47821',
    api = createAPI(engine, host, new EventTarget(), root)
  const body = { run, source: { file: file.file } }
  const request = (value: unknown = body, origin = 'http://' + host) =>
    api.request('/api/visual', {
      method: 'POST',
      headers: { host, origin, 'Content-Type': 'application/json', 'X-Orbit-Client': '1' },
      body: JSON.stringify(value),
    })
  assert.equal((await request()).status, 404)
  assert.equal(db.finishVisual(run, fence(file), files), true)
  assert.equal(db.finishVisual(run, 'overwritten', files), false)
  rmSync(join(dir, file.file))
  assert.equal((await request(body, 'https://other.invalid')).status, 403)
  assert.equal((await request({ run, source: { file: '../source.png' } })).status, 400)
  assert.equal((await request({ run, source: { file: 'other.png' } })).status, 404)
  assert.equal((await request({ run, source: { attachment: 1 } })).status, 404)
  assert.ok(!visualRequest.safeParse({ ...body, folder: root }).success)
  const answer = await request()
  assert.equal(answer.status, 200)
  assert.equal(
    ((await answer.json()) as { data: string }).data,
    Buffer.from(files.get('day.png')!).toString('base64'),
  )
  db.execute({ type: 'settings.intelligence', enabled: false })
  assert.equal((await request()).status, 404)
})
