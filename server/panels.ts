import { allowOrigin, type Tailnet } from './access.ts'
import type { BrowserManager } from './browser.ts'
import type { Server } from 'node:http'
import { WebSocketServer } from 'ws'
import type { Workspace } from '../workspace.ts'
import { attachConsole } from './terminal.ts'

export function attachPanels(
  server: Server,
  db: Workspace,
  port: number,
  browser: BrowserManager,
  tailnet?: Tailnet,
  deployment?: import('./deployment.ts').Deployment,
) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 })
  const authority = '127.0.0.1:' + port
  server.on('upgrade', (req, socket, head) => {
    const parsed = /^\/api\/(console|browser)\/([\da-f-]{36})$/.exec(req.url ?? '')
    if (!parsed || !allowOrigin(authority, req.headers, tailnet, true)) {
      socket.destroy()
      return
    }
    if (deployment?.held) {
      socket.destroy()
      return
    }
    const id = parsed[2]
    let manualOnly = false
    try {
      const target = db.target(id)
      manualOnly = target.kind === 'room'
      if (target.archived) {
        socket.destroy()
        return
      }
    } catch {
      socket.destroy()
      return
    }
    sockets.handleUpgrade(req, socket, head, (ws) => {
      if (deployment) {
        deployment.panels++
        ws.once('close', () => {
          deployment.panels--
        })
      }
      ws.on('error', () => ws.terminate())
      if (parsed[1] === 'browser') {
        void browser.attach(ws, id, manualOnly)
        return
      }
      void attachConsole(ws, id, port).catch(() => ws.close(1011))
    })
  })
  return () => {
    for (const ws of sockets.clients) ws.terminate()
    sockets.close()
  }
}
