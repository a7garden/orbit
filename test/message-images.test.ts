import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Workspace } from '../workspace.ts'
import { createAPI } from '../server/api.ts'
import { Engine } from '../server/engine.ts'
import { turnContent } from '../server/message-images.ts'
import { insertPhotos, removePhoto, photoAtKey } from '../plugins/threads/photos.ts'
import { modelContext } from '../shared/pi.ts'
import { imageCount, messageImages } from '../shared/message-images.ts'

const png =
  'iVBORw0KGgoAAAANSUhEUgAAAGAAAABgAQAAAADK40qVAAAAHklEQVR4nGP8z4AATEhshlEOwyiHYZQzGgYQMDQ5ALNbAb8tf01jAAAAAElFTkSuQmCC'
const picture = { slot: 1, data: png }

test('pasting in the middle inserts references at the selection, not at the end; deleting preserves the other numbers', () => {
  const file = new File(['png'], 'photo.png', { type: 'image/png' })
  const first = insertPhotos('앞선택뒤', [], [file], 1, 3)
  assert.equal(first.value, '앞[이미지 #1]뒤')
  assert.equal(first.value.slice(first.caret), '뒤')
  const inside = insertPhotos(first.value, first.photos, [file], 3, 3)
  assert.equal(inside.value, '앞[이미지 #1][이미지 #2]뒤')
  assert.equal(inside.photos.length, 2)
  const second = insertPhotos(first.value, first.photos, [file], 0, 0)
  assert.equal(second.value, '[이미지 #2]앞[이미지 #1]뒤')
  assert.equal(photoAtKey(second.value, second.photos, 0, 'Delete')?.slot, 2)
  assert.equal(photoAtKey(second.value, second.photos, second.caret, 'Backspace')?.slot, 2)
  assert.equal(photoAtKey(second.value, second.photos, second.caret, 'Delete'), undefined)
  assert.deepEqual(removePhoto(second.value, 2, second.caret), { value: first.value, caret: 0 })
  assert.deepEqual(removePhoto(first.value, 1, 4), { value: '앞뒤', caret: 1 })
  assert.deepEqual(removePhoto(first.value, 1, first.caret), { value: '앞뒤', caret: 1 })
  assert.throws(() => insertPhotos('', [], Array(imageCount + 1).fill(file), 0, 0), /장까지/)
  assert.throws(
    () => insertPhotos('', [], [new File(['xml'], 'doc.svg', { type: 'image/svg+xml' })], 0, 0),
    /PNG/,
  )
  const intro = '이전 [이미지 #1]\n[요청]\n'
  const mixed = turnContent(intro + first.value + '\n[요청]\n첨부', [picture], intro.length)
  assert.ok(Array.isArray(mixed))
  assert.deepEqual(mixed[0], { type: 'text', text: intro + '앞[이미지 #1]' })
  const parts = turnContent(second.value, [
    { slot: 1, data: 'one' },
    { slot: 2, data: 'two' },
  ])
  assert.ok(Array.isArray(parts))
  assert.deepEqual(
    parts.map((part) => (part.type === 'text' ? part.text : part.data)),
    ['[이미지 #2]', 'two', '앞[이미지 #1]', 'one', '뒤'],
  )
})

test('a new model shows its own limit without attributing the old context to it', () => {
  const data = {
    defaultModel: 'local/a',
    thinking: 'medium',
    commands: [],
    models: [
      { key: 'local/a', name: 'A', contextWindow: 32000, images: true },
      { key: 'local/b', name: 'B', contextWindow: 128000, images: false },
    ],
  }
  const stats = {
    model: 'local/a',
    total: 56000,
    input: 50000,
    output: 6000,
    context: 8000,
    capacity: 32000,
    at: 1,
  }
  const active = modelContext(data, null, stats)
  assert.equal(active.thinking, '중간')
  assert.equal(active.percent, 25)
  assert.equal(active.used, 8000)
  const next = modelContext(data, 'local/b', stats)
  assert.equal(next.used, null)
  assert.equal(next.percent, null)
  assert.equal(next.capacity, 128000)
  assert.equal(next.images, false)
  assert.equal(modelContext(undefined, null, stats).percent, 25)
})

test('only validated images with a reference are persisted; authenticated reads and replay keep the exact attachment', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'orbit-message-images-'))
  const path = join(home, 'test.sqlite')
  let db = new Workspace(path)
  t.after(() => {
    db.close()
    rmSync(home, { recursive: true, force: true })
  })
  const thread = db.ensureMain()
  const runtime = {
    async catalog() {
      return {
        defaultModel: 'local/a',
        commands: [],
        thinking: 'medium',
        models: [
          {
            key: 'local/a',
            name: 'A',
            contextWindow: 32000,
            images: true,
            levels: ['low', 'medium', 'high'] as ('low' | 'medium' | 'high')[],
          },
          { key: 'local/b', name: 'B', contextWindow: 12000, images: false },
        ],
      }
    },
    async open() {
      throw Error('unexpected session')
    },
    async send() {
      throw Error('unexpected send')
    },
    async read() {
      throw Error('unexpected read')
    },
    async stop() {
      return false
    },
  }
  const engine = new Engine(db, home, runtime)
  const host = '127.0.0.1:47821'
  const api = createAPI(engine, host, new EventTarget(), home)
  const headers = { host, 'X-Orbit-Client': '1', 'Content-Type': 'application/json' }
  const message = {
    type: 'message.send' as const,
    thread,
    request: crypto.randomUUID(),
    prompt: 'A [이미지 #1] B',
    images: [picture],
  }
  const post = (value: unknown) =>
    api.request('/api/message-images', { method: 'POST', headers, body: JSON.stringify(value) })
  assert.equal(messageImages.safeParse([picture, picture]).success, false)
  assert.equal(
    (await post({ ...message, images: [{ ...picture, data: Buffer.alloc(100).toString('base64') }] })).status,
    409,
  )
  assert.equal((await post({ ...message, prompt: 'no marker' })).status, 409)
  assert.equal(db.view('pi').runs.length, 0)
  await engine.execute({ type: 'model.pick', id: thread, model: 'local/b' })
  assert.equal((await post(message)).status, 409)
  await assert.rejects(
    engine.execute({ type: 'model.pick', id: thread, model: 'local/b', thinking: 'high' }),
    /추론 강도/,
  )
  await engine.execute({ type: 'model.pick', id: thread, model: null, thinking: 'high' })
  assert.equal(db.target(thread).thinking, 'high')
  assert.equal((await post(message)).status, 200)
  await engine.execute({ type: 'model.pick', id: thread, model: null, thinking: null })
  assert.equal(db.target(thread).thinking, null)
  assert.equal(db.run(message.request).thinking, 'high')
  assert.equal((await post(message)).status, 200)
  const state = db.view('pi')
  assert.equal(state.runs.length, 1)
  assert.deepEqual(state.runs[0].imageSlots, [1])
  assert.equal(JSON.stringify(state).includes(png), false)
  const url = '/api/message-images/' + message.request + '/1'
  assert.equal((await api.request(url, { headers: { host } })).status, 403)
  assert.equal(
    (await api.request(url, { headers: { ...headers, Origin: 'https://other.invalid' } })).status,
    403,
  )
  assert.equal((await api.request(url + '0', { headers })).status, 404)
  const img = await api.request(url, { headers })
  assert.equal(img.headers.get('cache-control'), 'no-store')
  assert.equal(img.headers.get('content-type'), 'image/png')
  assert.equal(Buffer.from(await img.arrayBuffer()).toString('base64'), png)
  assert.throws(() => db.execute({ ...message, images: undefined }), /다른 요청/)
  const bot = db.execute({ type: 'staff.add', name: 'B', role: 'test', project: null })
  const room = db.execute({ type: 'room.add', name: '회의', members: [thread, bot] })
  await engine.execute({ type: 'model.pick', id: bot, model: 'local/b' })
  assert.equal((await post({ ...message, thread: room, request: crypto.randomUUID() })).status, 409)
  await engine.execute({ type: 'model.pick', id: bot, model: 'local/a', thinking: 'low' })
  const round = await engine.execute({ ...message, thread: room, request: crypto.randomUUID() })
  const replies = db.view('pi').runs.filter((r) => r.round_id === round)
  assert.equal(replies.length, 2)
  assert.equal(replies.find((r) => r.speaker === bot)?.thinking, 'low')
  assert.ok(replies.every((r) => r.imageSlots?.[0] === 1))
  assert.deepEqual(db.images(round), [picture])
  assert.deepEqual(db.images(replies.find((r) => r.id !== round)!.id), [])
  assert.equal(db.claim()?.id, message.request)
  db.running(message.request)
  const gallery = {
    type: 'gallery',
    title: 'Original',
    scenes: [
      { label: 'Photo', panels: [{ kind: 'image', caption: 'Original', alt: 'Photo', attachment: 1 }] },
    ],
  }
  db.finish(message.request, 'done', '```orbit-ui\n' + JSON.stringify(gallery) + '\n```')
  const preview = (attachment: number) =>
    api.request('/api/visual', {
      method: 'POST',
      headers,
      body: JSON.stringify({ run: message.request, source: { attachment } }),
    })
  assert.deepEqual(await (await preview(1)).json(), { data: png })
  assert.equal((await preview(2)).status, 404)
  db.execute({ type: 'message.send', thread, request: crypto.randomUUID(), prompt: 'plain text' })
  assert.ok(db.view('pi', 1, thread).earlier)
  assert.deepEqual(
    db.view('pi', 1, thread, message.request).runs.find((r) => r.id === message.request)?.imageSlots,
    [1],
  )
  await engine.close()
  db.close()
  db = new Workspace(path)
  assert.deepEqual(db.images(message.request), [picture])
})
