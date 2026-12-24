import { z } from 'zod'
export const modelKey = z
  .string()
  .max(200)
  .regex(/^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._:/-]+$/)
export const thinkingLevel = z.enum(['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'])
export type Thinking = z.infer<typeof thinkingLevel>
export const thinkingName: Record<Thinking, string> = {
  off: '끄기',
  minimal: '최소',
  low: '낮음',
  medium: '중간',
  high: '높음',
  xhigh: '매우 높음',
  max: '최대',
}
export type ModelItem = {
  key: string
  name: string
  contextWindow: number
  images?: boolean
  levels?: Thinking[]
  defaultThinking?: Thinking
}
export type PiCatalog = {
  models: ModelItem[]
  defaultModel: string
  thinking: string
  commands: { name: string; source: 'skill' | 'prompt'; description: string }[]
}
export const quotaWindow = z.strictObject({
  minutes: z.number().int().positive().max(525600),
  used: z.number().min(0).max(100),
  resetAt: z.number().int().nonnegative(),
})
export const quotaInfo = z.array(quotaWindow).min(1).max(2)
export type QuotaWindow = z.infer<typeof quotaWindow>
export type AccountUsage = { at: number; windows: QuotaWindow[] }
export type TokenTotals = { input: number; output: number; total: number }
// Never combine an old model's token count with the newly selected model's limit.
export function modelContext(
  catalog: PiCatalog | undefined,
  configured?: string | null,
  stats?: SessionUsage,
  override?: Thinking | null,
) {
  const key = configured || catalog?.defaultModel || stats?.model
  const model = catalog?.models.find((item) => item.key === key)
  const latest = stats?.model === key ? stats : undefined
  const capacity = latest?.capacity || model?.contextWindow || 0
  const used = latest?.context ?? null
  const percent = capacity && used != null ? Math.round((used / capacity) * 100) : null
  const levels = model?.levels ?? []
  const selected = override && levels.includes(override) ? override : null
  const fallback = thinkingLevel.safeParse(catalog?.thinking)
  const level =
    selected ??
    model?.defaultThinking ??
    (fallback.success && key === catalog?.defaultModel ? fallback.data : null)
  return {
    key,
    label: model?.name || key?.split('/').slice(1).join('/') || 'Pi 기본 모델',
    levels,
    level,
    selected,
    thinking: level && (levels.length > 1 || level !== 'off') ? thinkingName[level] : undefined,
    images: model?.images,
    capacity,
    used,
    percent,
  }
}

export type SessionUsage = {
  models?: Record<string, TokenTotals>
  model: string
  total: number
  input: number
  output: number
  context: number | null
  capacity: number
  at: number
}
