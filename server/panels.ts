import { codingTools } from '../shared/plugin-host.ts'
import { executable } from './chat-cli.ts'
import { homedir } from 'node:os'
import { allowOrigin } from './access.ts'
import type { Tailnet } from './access.ts'
import { authorizedOrigin, type CloudAccess } from './cloud-access.ts'
import type { BrowserManager } from './browser.ts'
import type { Server } from 'node:http'
import { WebSocketServer } from 'ws'
import type { Workspace } from '../workspace.ts'
import { TerminalLease } from './terminal-lease.ts'
import { serverHost } from './thing-host.ts'

export function attachPanels(
  server: Server,
  db: Workspace,
  port: number,
  browser: BrowserManager,
  tailnet?: Tailnet,
  deployment?: import('./deployment.ts').Deployment,
  cloud?: CloudAccess,
  localShell: boolean | ((agent: boolean) => boolean) = false,
) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 })
  let terminals = 0
  const leases = new Map<string, TerminalLease>()
  const authority = '127.0.0.1:' + port
  server.on('upgrade', async (req, socket, head) => {
    const parsed = /^\/api\/([a-z][a-z0-9-]*)\/([\da-f-]{36})(\?(?:shell|agent=([a-z]+)(&fork)?))?$/.exec(
      req.url ?? '',
    )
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
    let shellFolder: string | undefined
    let agentArgv: string[] | undefined
    try {
      const target = db.target(id)
      manualOnly = target.kind === 'room'
      if (
        parsed[1] === 'browser' &&
        db.browserProfile(id) !== 'private' &&
        !allowOrigin(authority, req.headers, undefined, true)
      )
        return void socket.destroy()
      if (parsed[3]) {
        const policy = db.effective(target)
        const requestedEngine = parsed[4]
        if (
          parsed[1] !== 'console' ||
          !(typeof localShell === 'function' ? localShell(!!requestedEngine) : localShell) ||
          tailnet ||
          cloud ||
          manualOnly ||
          req.socket.remoteAddress !== '127.0.0.1' ||
          !allowOrigin(authority, req.headers, undefined, true) ||
          !policy.tools.includes('bash')
        ) {
          socket.destroy()
          return
        }
        if (requestedEngine) {
          const { engine } = policy
          if (
            engine === 'orbit' ||
            engine !== requestedEngine ||
            policy.tools.length !== codingTools.length
          ) {
            socket.destroy()
            return
          }
          agentArgv = executable(engine)
          if (!agentArgv) {
            socket.destroy()
            return
          }
        }
        shellFolder = target.project ? db.workdir(target, homedir()) : homedir()
        if (parsed[5]) {
          const session = target.project && requestedEngine && db.cliSession(id, requestedEngine, shellFolder)
          if (!session || !agentArgv) return void socket.destroy()
          agentArgv = [
            ...agentArgv,
            ...(requestedEngine === 'claude' ? ['--resume', session, '--fork-session'] : ['fork', session]),
          ]
        }
      }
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
      // Only after the normal origin, policy, engine, and folder checks. A
      // resume must never silently spawn a new shell or attach to another tab.
      const protocol = /^orbit-pty-(start|resume)-([a-f0-9-]{36})$/.exec(ws.protocol)
      let lease: TerminalLease | undefined
      if (protocol) {
        if (!shellFolder || parsed[1] !== 'console') return ws.close(1008)
        const [, action, key] = protocol
        const scope = JSON.stringify([id, shellFolder, agentArgv])
        if (action === 'resume') {
          if (!leases.get(key)?.attach(scope, ws)) ws.close(1008)
          return
        }
        if (leases.has(key)) return ws.close(1008)
        if (terminals >= db.policy().terminalLimit) return ws.close(1013, 'terminal limit')
        lease = new TerminalLease(scope, ws)
        leases.set(key, lease)
        lease.once('close', () => leases.delete(key))
      }
      const lifetime = lease ?? ws
      if (parsed[1] === 'console') {
        if (terminals >= db.policy().terminalLimit) return ws.close(1013, 'terminal limit')
        terminals++
        lifetime.once('close', () => {
          terminals--
        })
      }
      if (deployment) {
        deployment.panels++
        lifetime.once('close', () => {
          deployment.panels--
        })
      }
      void attach({ ws, lease, id, port, manualOnly, browser, shellFolder, agentArgv }).catch(() =>
        lifetime.close(1011),
      )
    })
  })
  return () => {
    for (const lease of leases.values()) lease.close(1001)
    for (const ws of sockets.clients) ws.terminate()
    sockets.close()
  }
}
