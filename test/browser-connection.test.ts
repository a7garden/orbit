import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { connectBrowser } from '../plugins/browser/connection.ts'

function panel(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  const original = globalThis.WebSocket
  const sockets: Socket[] = []
  const notices: { message: string; retrying: boolean; clear: boolean }[] = []
  const sent: string[] = []
  let ready = 0
  let frames = 0
  class Socket {
    static OPEN = 1
    readyState = 1
    onclose?: (event: { code: number; reason: string }) => void
    onmessage?: (event: { data: unknown }) => void
    constructor() {
      sockets.push(this)
    }
    send(text: string) {
      sent.push(text)
    }
    close() {
      this.readyState = 3
    }
    drop(code = 1006, reason = '') {
      this.onclose?.({ code, reason })
    }
    state() {
      this.onmessage?.({ data: JSON.stringify({ tabs: [], current: 0 }) })
    }
    frame() {
      this.onmessage?.({ data: new Blob() })
    }
  }
  globalThis.WebSocket = Socket as unknown as typeof WebSocket
  const stop = connectBrowser(
    'thread',
    () => ready++,
    () => frames++,
    (message, retrying, clear) => notices.push({ message, retrying, clear }),
  )
  t.after(() => {
    stop()
    globalThis.WebSocket = original
  })
  return {
    sockets,
    notices,
    sent,
    stop,
    frames: () => frames,
    ready: () => ready,
    tick: (ms: number) => t.mock.timers.tick(ms),
  }
}

test('static pages stay connected; missing pong retries and panel cleanup cancels retries', (t) => {
  const p = panel(t)
  const first = p.sockets[0]
  first.state()
  assert.equal(p.ready(), 0)
  first.frame()
  assert.equal(p.ready(), 1)
  p.tick(20000)
  assert.deepEqual(p.sent, ['ping'])
  first.onmessage?.({ data: 'pong' })
  p.tick(20000)
  assert.deepEqual(p.notices, [])
  p.tick(15000)
  assert.equal(first.readyState, 3)
  p.tick(500)
  const next = p.sockets[1]
  next.frame()
  next.state()
  assert.equal(p.ready(), 2)
  next.drop()
  p.stop()
  p.tick(60000)
  assert.equal(p.sockets.length, 2)
})

test('no first frame triggers retry; rapid drops exhaust the retry budget', (t) => {
  const p = panel(t)
  p.sockets[0].state()
  p.tick(30000)
  assert.equal(p.notices[0].retrying, true)
  for (const delay of [500, 1000, 2000, 4000, 8000, 10000, 15000]) {
    p.tick(delay)
    const socket = p.sockets.at(-1)!
    socket.state()
    socket.frame()
    socket.drop()
  }
  assert.equal(p.notices.at(-1)?.retrying, false)
  p.tick(60000)
  assert.equal(p.sockets.length, 8)
})

test('keep the last frame until a verified replacement, clear it if another window took over', (t) => {
  const p = panel(t)
  const first = p.sockets[0]
  first.frame()
  assert.equal(p.frames(), 0)
  first.state()
  assert.equal(p.frames(), 1)
  first.drop()
  assert.equal(p.notices[0].clear, false)
  p.tick(500)
  const next = p.sockets[1]
  next.frame()
  assert.equal(p.frames(), 1)
  next.drop(1008, 'occupied')
  assert.equal(p.notices[1].clear, true)
  assert.equal(p.notices[1].retrying, false)
  p.tick(60000)
  assert.equal(p.sockets.length, 2)
})

test('tab metadata cannot mask a stalled image stream', (t) => {
  const p = panel(t)
  const socket = p.sockets[0]
  socket.state()
  socket.frame()
  p.tick(19000)
  socket.state()
  p.tick(1000)
  assert.deepEqual(p.sent, ['ping'])
  socket.state()
  p.tick(15000)
  assert.equal(socket.readyState, 3)
})

test('slow reconnects stop before the host discards idle tabs', (t) => {
  const p = panel(t)
  p.sockets[0].drop()
  for (const ms of [500, 30000, 1000, 30000, 2000, 26500]) p.tick(ms)
  assert.equal(p.notices.at(-1)?.retrying, false)
  assert.equal(p.sockets.length, 4)
})

for (const [code, reason, expected] of [
  [1008, 'occupied', /다른 창/],
  [1011, 'launch', /Chrome/],
  [1000, '', /닫혔/],
] as const) {
  test(`no automatic takeover or relaunch after ${code}`, (t) => {
    const p = panel(t)
    p.sockets[0].drop(code, reason)
    p.tick(60000)
    assert.equal(p.sockets.length, 1)
    assert.equal(p.notices[0].retrying, false)
    assert.match(p.notices[0].message, expected)
  })
}
