import { Connection, localDaemon, openTerminal, type RemoteTerminal } from '@earendil-works/pi-env'
import { fileURLToPath } from 'node:url'
import { WebSocket } from 'ws'
import { z } from 'zod'

const resize = z.strictObject({ cols: z.int().min(2).max(512), rows: z.int().min(1).max(300) })
const cli = fileURLToPath(new URL('../../server/cli.ts', import.meta.url))

// Pass profile locations and terminal settings, not the host's API keys or orchestration environment.
export function shellEnvironment(env: NodeJS.ProcessEnv) {
  const keep =
    /^(?:HOME|SHELL|USER|LOGNAME|PATH|LANG|LC_\w+|TMPDIR|TMP|TEMP|ZDOTDIR|XDG_CONFIG_HOME|XDG_DATA_HOME|STARSHIP_CONFIG|SystemRoot|WINDIR|ComSpec|PATHEXT|ProgramFiles(?:\(x86\))?|APPDATA|LOCALAPPDATA|USERPROFILE|USERNAME|HOMEDRIVE|HOMEPATH|PSModulePath)$/i
  const result: Record<string, string> = {
    TERM: 'xterm-256color',
    COLORTERM: 'truecolor',
    TERM_PROGRAM: 'Orbit',
    LANG: 'en_US.UTF-8',
  }
  for (const [key, value] of Object.entries(env)) if (value && keep.test(key)) result[key] = value
  return result
}

export async function attachConsole(
  ws: WebSocket | import('../../server/terminal-lease.ts').TerminalLease,
  thread: string,
  port: number,
  shellFolder?: string,
  agentArgv?: string[],
) {
  // Only a validated local shell request supplies a working directory.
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
      cwd: shellFolder ?? fileURLToPath(new URL('../..', import.meta.url)),
      ...size,
      inheritEnv: false,
      argv: shellFolder ? agentArgv : [process.execPath, cli, 'chat', thread, '--port', String(port)],
      env: shellFolder ? shellEnvironment(process.env) : { TERM: 'xterm-256color', LANG: 'en_US.UTF-8' },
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
