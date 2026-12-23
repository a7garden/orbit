import { Connection, localDaemon, openTerminal, type RemoteTerminal } from '@earendil-works/pi-env'
import { fileURLToPath } from 'node:url'
import { WebSocket } from 'ws'
import { z } from 'zod'

const resize = z.strictObject({ cols: z.int().min(2).max(512), rows: z.int().min(1).max(300) })
const cli = fileURLToPath(new URL('../../server/cli.ts', import.meta.url))

export async function attachConsole(ws: WebSocket, thread: string, port: number) {
  // One fixed executable and argv, never a server-supplied command or interactive system shell.
  const connection = new Connection({ command: [localDaemon()] })
  let term: RemoteTerminal | undefined
  let size = { cols: 80, rows: 24 }
  const input: Buffer[] = []
  const cleanup = () => {
    term?.close()
    void connection.close().catch(() => {})
  }
  ws.once('close', cleanup)
  ws.on('message', (message, isBinary) => {
    if (!Buffer.isBuffer(message)) return ws.close(1003)
    if (isBinary) {
      if (term) term.write(message)
      else if (input.length < 8) input.push(message)
      return
    }
    try {
      size = resize.parse(JSON.parse(message.toString()))
      term?.resize(size.cols, size.rows)
    } catch {
      ws.close(1008)
    }
  })
  try {
    term = await openTerminal(connection, {
      cwd: fileURLToPath(new URL('../..', import.meta.url)),
      ...size,
      inheritEnv: false,
      argv: [process.execPath, cli, 'chat', thread, '--port', String(port)],
      env: { TERM: 'xterm-256color', LANG: 'en_US.UTF-8' },
      onData(bytes) {
        if (ws.readyState === WebSocket.OPEN) ws.send(bytes, { binary: true })
      },
    })
    if (ws.readyState !== WebSocket.OPEN) {
      cleanup()
      return
    }
    term.resize(size.cols, size.rows)
    for (const chunk of input) term.write(chunk)
    await term.exited
    ws.close(1000)
  } catch {
    ws.close(1011)
  }
}
