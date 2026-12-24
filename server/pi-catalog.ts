import { modelKey, type PiCatalog, type Thinking, type ModelItem, type SessionUsage } from '../shared/pi.ts'

// Never forward raw SDK model objects (headers/base URLs), command paths or session metadata.
export function catalogFrom(state: {
  model?: { provider: string; id: string }
  thinkingLevel?: string
  models: readonly {
    provider: string
    id: string
    name: string
    contextWindow?: number
    input?: readonly string[]
    levels?: Thinking[]
    defaultThinking?: Thinking
  }[]
  commands: readonly { source: string; name: string; description?: string }[]
}): PiCatalog {
  const models: ModelItem[] = []
  for (const m of state.models) {
    const key = modelKey.safeParse(m.provider + '/' + m.id)
    if (key.success && typeof m.name === 'string')
      models.push({
        key: key.data,
        name: m.name.slice(0, 100),
        contextWindow: natural(m.contextWindow),
        images: m.input?.includes('image'),
        levels: m.levels,
        defaultThinking: m.defaultThinking,
      })
  }
  const commands: PiCatalog['commands'] = []
  for (const c of state.commands) {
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
    defaultModel:
      state.model && (state.model.provider !== 'unknown' || state.model.id !== 'unknown')
        ? state.model.provider + '/' + state.model.id
        : '',
    thinking: String(state?.thinkingLevel ?? '').slice(0, 24),
  }
}
function natural(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0
}

export type Counts = {
  input?: number
  output?: number
  cacheRead?: number
  cacheWrite?: number
  totalTokens?: number
}
export function modelUsage(entries: Iterable<[string, Counts]>, sdk = false) {
  const sums = new Map<string, import('../shared/pi.ts').TokenTotals>()
  for (const [model, c] of entries) {
    const key = modelKey.safeParse(model).success ? model : 'unknown'
    const row = sums.get(key) ?? { input: 0, output: 0, total: 0 }
    row.input += natural(c.input)
    row.output += natural(c.output)
    row.total += sdk
      ? natural(c.input) + natural(c.output) + natural(c.cacheRead) + natural(c.cacheWrite)
      : natural(c.totalTokens)
    sums.set(key, row)
  }
  return Object.fromEntries(sums)
}
export function sessionStats(
  model: string,
  stats: any,
  models?: SessionUsage['models'],
): SessionUsage | undefined {
  if (!stats?.tokens || !modelKey.safeParse(model).success) return
  return {
    model,
    ...(models && Object.keys(models).length ? { models } : {}),
    total: natural(stats.tokens.total),
    input: natural(stats.tokens.input),
    output: natural(stats.tokens.output),
    context: stats.contextUsage?.tokens == null ? null : natural(stats.contextUsage.tokens),
    capacity: natural(stats.contextUsage?.contextWindow),
    at: Date.now(),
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
