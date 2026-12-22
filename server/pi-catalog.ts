import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { modelKey, type PiCatalog, type ModelItem, type SessionUsage } from '../shared/pi.ts'

// Never forward raw RPC model objects (headers/base URLs), command paths or session metadata.
export function catalogFrom(data: Map<string, any>): PiCatalog {
  const state = data.get('get_state')
  const models: ModelItem[] = []
  for (const m of data.get('get_available_models')?.models ?? []) {
    const key = modelKey.safeParse(m.provider + '/' + m.id)
    if (key.success && typeof m.name === 'string')
      models.push({ key: key.data, name: m.name.slice(0, 100), contextWindow: natural(m.contextWindow) })
  }
  const commands: PiCatalog['commands'] = []
  for (const c of data.get('get_commands')?.commands ?? []) {
    if (
      (c.source === 'skill' || c.source === 'prompt') &&
      typeof c.name === 'string' &&
      /^[\p{L}\p{N}:._-]{1,100}$/u.test(c.name)
    )
      commands.push({
        name: c.name,
        source: c.source,
        description: String(c.description ?? '').slice(0, 140),
      })
  }
  return {
    models,
    commands,
    defaultModel: state?.model ? state.model.provider + '/' + state.model.id : '',
    thinking: String(state?.thinkingLevel ?? '').slice(0, 24),
  }
}
function natural(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0
}

export function sessionStats(model: string, stats: any): SessionUsage | undefined {
  if (!stats?.tokens || !modelKey.safeParse(model).success) return
  return {
    model,
    total: natural(stats.tokens.total),
    input: natural(stats.tokens.input),
    output: natural(stats.tokens.output),
    context: stats.contextUsage?.tokens == null ? null : natural(stats.contextUsage.tokens),
    capacity: natural(stats.contextUsage?.contextWindow),
    at: Date.now(),
  }
}

export async function queryPi(bin: string, cwd: string) {
  const { ORBIT_SERVE_HOST, ORBIT_SERVE_LOGIN, ...env } = process.env
  const child = spawn(bin, ['--mode', 'rpc', '--no-session', '--no-tools', '--no-context-files'], {
    cwd,
    env,
    stdio: ['pipe', 'pipe', 'ignore'],
    timeout: 12000,
    killSignal: 'SIGKILL',
  })
  const lines = createInterface({ input: child.stdout })
  const commands = ['get_state', 'get_available_models', 'get_commands']
  const data = new Map<string, unknown>()
  child.on('error', () => lines.close())
  child.stdin.on('error', () => lines.close())
  try {
    for (const type of commands) child.stdin.write(JSON.stringify({ type, id: type }) + '\n')
    for await (const line of lines) {
      let e
      try {
        e = JSON.parse(line)
      } catch {
        continue
      }
      if (e.type === 'response' && commands.includes(e.id)) data.set(e.id, e.success ? e.data : null)
      if (data.size === commands.length) break
    }
    if (!data.get('get_state') || !data.get('get_available_models'))
      throw Error('Pi 목록을 가져오지 못했습니다.')
    return catalogFrom(data)
  } finally {
    lines.close()
    child.stdin.end()
    child.kill()
  }
}

// Pi's Codex transport reports the reset in rounded minutes. Never schedule from a
// user message, ordinary answer, generic 429, credit exhaustion or ambiguous disconnect.
export function usageReset(
  error: unknown,
  windows: import('../shared/pi.ts').QuotaWindow[],
  now = Date.now(),
) {
  if (
    typeof error !== 'string' ||
    !/^You have hit your ChatGPT usage limit(?: \([^\r\n]{1,80}\))?\./i.test(error)
  )
    return
  const reset = windows.filter((w) => w.used >= 100 && w.resetAt > now).map((w) => w.resetAt)
  if (reset.length) return Math.max(...reset) + 30_000
  const mins = error.match(/Try again in ~?(\d{1,5}) min\./i)?.[1]
  if (!mins || Number(mins) > 10080) return
  return now + (Number(mins) + 1) * 60_000
}
