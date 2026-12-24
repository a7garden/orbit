import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { WebSocket, WebSocketServer } from 'ws'
import { connectBrowser } from '../plugins/browser/connection.ts'
import { BrowserManager } from '../server/browser.ts'
import type { BrowserState } from '../shared/browser.ts'

test(
  'connected browser accepts Pi and direct input together, subject to live policy',
  { timeout: 30000 },
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'orbit-browser-'))
    const server = createServer((req, res) => {
      res.setHeader('Content-Type', 'text/html')
      res.end(`<title>${req.url === '/next' ? 'Next' : 'Test'}</title><h1>Example</h1>
      <button onclick="this.textContent='Done'">Start</button><input value="private"><input type="password" value="secret"><input type="checkbox" aria-label="Show" value="private">`)
    })
    const sockets = new WebSocketServer({ server })
    const id = crypto.randomUUID()
    const blocked = new Set<string>()
    const browser = new BrowserManager(
      root,
      (thread, url) => thread === id && !blocked.has(new URL(url).origin),
    )
    t.after(async () => {
      for (const socket of sockets.clients) socket.terminate()
      sockets.close()
      await browser.close()
      server.close()
      await rm(root, { recursive: true, force: true })
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const host = '127.0.0.1:' + address.port
    const origin = 'http://' + host
    const inspect = () => browser.agent(id, { action: 'inspect' })
    const instruction = () => browser.instruction(id, address.port)
    const denied = () => assert.rejects(inspect(), /제어할 수 있는 웹 페이지/)
    async function connect(manualOnly: boolean) {
      const connection = once(sockets, 'connection')
      const client = new WebSocket('ws://' + host)
      const [socket] = await connection
      const waitFor = (title: string) =>
        new Promise<void>((resolve, reject) => {
          function read(data: Buffer, binary: boolean) {
            if (binary) return
            const state: BrowserState = JSON.parse(data.toString())
            if (state.tabs[state.current]?.title !== title) return
            client.off('message', read)
            client.off('close', closed)
            resolve()
          }
          function closed() {
            reject(Error('Browser closed before reaching ' + title))
          }
          client.on('message', read)
          client.once('close', closed)
        })
      const ready = waitFor(manualOnly ? 'Next' : '새 탭')
      await browser.attach(socket, id, manualOnly)
      await ready
      return {
        async pick() {
          const request = crypto.randomUUID()
          return new Promise<string>((resolve, reject) => {
            const timeout = setTimeout(() => reject(Error('Element selection timed out')), 5000)
            function read(data: Buffer, binary: boolean) {
              if (binary) return
              const state: BrowserState = JSON.parse(data.toString())
              if (state.picked?.request !== request && state.canPick) return
              clearTimeout(timeout)
              client.off('message', read)
              resolve(state.picked?.path ?? '')
            }
            client.on('message', read)
            client.send(JSON.stringify({ action: 'pick', x: 0.025, y: 0.035, request }))
          })
        },
        async manual(enabled: boolean) {
          const updated = new Promise<void>((resolve) => {
            function read(data: Buffer, binary: boolean) {
              if (binary || JSON.parse(data.toString()).manual !== enabled) return
              client.off('message', read)
              resolve()
            }
            client.on('message', read)
          })
          client.send(JSON.stringify({ action: 'manual', enabled }))
          await updated
        },
        async visit(path: string, title: string) {
          const loaded = waitFor(title)
          client.send(JSON.stringify({ action: 'navigate', url: origin + path }))
          await loaded
        },
        async disconnect() {
          const closed = once(socket, 'close')
          client.close()
          await closed
        },
      }
    }
    assert.match(await instruction(), /open/)
    let connecting: ReturnType<typeof connect> | undefined
    await browser.agent(id, { action: 'open', url: origin + '/' }, () => {
      connecting = connect(false)
    })
    const panel = await connecting!
    await assert.rejects(browser.agent(id, { action: 'open', url: 'file:///no' }))
    assert.match(await instruction(), /inspect/)
    assert.deepEqual(await inspect(), {
      labels: [
        { type: 'H1', name: 'Example' },
        { type: 'BUTTON', name: 'Start' },
        { type: 'checkbox', name: 'Show', selected: false },
      ],
    })
    assert.match(await panel.pick(), /^body:nth-of-type\(1\) > h1:nth-of-type\(1\)$/)
    await panel.manual(true)
    assert.equal(await panel.pick(), '')
    await assert.rejects(inspect())
    assert.equal(await instruction(), '')
    await panel.manual(false)
    await browser.agent(id, { action: 'click', role: 'button', name: 'Start' })
    assert.match(JSON.stringify(await inspect()), /Done/)
    await browser.agent(id, { action: 'wait', role: 'button', name: 'Done' })
    await browser.agent(id, { action: 'click', role: 'checkbox', name: 'Show' })
    assert.match(JSON.stringify(await inspect()), /"selected":true/)
    blocked.add(origin)
    await assert.rejects(browser.agent(id, { action: 'open', url: origin + '/next' }))
    await denied()
    assert.equal(await instruction(), '')
    await panel.visit('/next', 'Next')
    await denied()
    blocked.clear()
    assert.deepEqual(await browser.agent(id, { action: 'scroll', direction: 'down' }), { ok: true })
    await panel.disconnect()
    await denied()
    const room = await connect(true)
    await assert.rejects(browser.agent(id, { action: 'open', url: origin + '/next' }))
    assert.equal(await instruction(), '')
    await denied()
    await room.disconnect()

    // Run the panel's real retry loop against the same live Chrome session.
    sockets.on('connection', (peer) => void browser.attach(peer, id, true))
    const NativeSocket = globalThis.WebSocket
    globalThis.WebSocket = class extends NativeSocket {
      constructor(path: string | URL) {
        super('ws://' + host + path)
      }
    }
    let requested = false
    const states: BrowserState[] = []
    const notices: boolean[] = []
    const restored = Promise.withResolvers<void>()
    const stop = connectBrowser(
      id,
      (ws, state) => {
        if (!requested) {
          requested = true
          ws.send(JSON.stringify({ action: 'new' }))
          return
        }
        if (state.tabs[state.current]?.title !== '새 탭') return
        states.push(state)
        if (states.length === 1) {
          ws.send('ping')
          ws.addEventListener('message', (event) => {
            if (event.data === 'pong') for (const peer of sockets.clients) peer.terminate()
          })
        } else if (notices.length) restored.resolve()
      },
      () => {},
      (message, retrying) => {
        notices.push(retrying)
        if (!retrying) restored.reject(new Error(message))
      },
    )
    try {
      await Promise.race([
        restored.promise,
        new Promise<never>((_, reject) => {
          const timer = setTimeout(() => reject(Error('No restored browser state')), 10000)
          t.after(() => clearTimeout(timer))
        }),
      ])
      assert.deepEqual(notices, [true])
      assert.deepEqual(states.at(-1), states[0])
      assert.ok(states[0].tabs.some((tab) => tab.title === 'Next'))
      assert.equal(states[0].tabs[states[0].current].url, 'about:blank')
    } finally {
      stop()
      globalThis.WebSocket = NativeSocket
    }
  },
)
