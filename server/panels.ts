import type { Tailnet } from './access.ts'
import { authorizedOrigin, type CloudAccess } from './cloud-access.ts'
import type { BrowserManager } from './browser.ts'
import type { Server } from 'node:http'
import { WebSocketServer } from 'ws'
import type { Workspace } from '../workspace.ts'
import { serverHost } from './thing-host.ts'

export function attachPanels(
  server: Server,
  db: Workspace,
  port: number,
  browser: BrowserManager,
  tailnet?: Tailnet,
  deployment?: import('./deployment.ts').Deployment,
  cloud?: CloudAccess,
) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 })
  let terminals = 0
  const authority = '127.0.0.1:' + port
  server.on('upgrade', async (req, socket, head) => {
    const parsed = /^\/api\/([a-z][a-z0-9-]*)\/([\da-f-]{36})$/.exec(req.url ?? '')
    if (
      !parsed ||
      !(await authorizedOrigin(authority, req.headers, tailnet, cloud, true)) ||
      socket.destroyed
    ) {
      socket.destroy()
      return
    }
    const attach = serverHost.find('socket', parsed[1])
    if (!attach || deployment?.held) {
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
      ws.on('error', () => ws.terminate())
      if (parsed[1] === 'console') {
        if (terminals >= db.policy().terminalLimit) return ws.close(1013, 'terminal limit')
        terminals++
        ws.once('close', () => {
          terminals--
        })
      }
      if (deployment) {
        deployment.panels++
        ws.once('close', () => {
          deployment.panels--
        })
      }
      void attach({ ws, id, port, manualOnly, browser }).catch(() => ws.close(1011))
    })
  })
  return () => {
    for (const ws of sockets.clients) ws.terminate()
    sockets.close()
  }
}
