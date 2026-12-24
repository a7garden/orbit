import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { WebSocket, WebSocketServer } from 'ws'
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
      <button onclick="this.textContent='Done'">Start</button><input value="private">`)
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
      ],
    })
    await browser.agent(id, { action: 'click', role: 'button', name: 'Start' })
    assert.match(JSON.stringify(await inspect()), /Done/)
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
  },
)
