import { z } from 'zod'
export const modelKey = z
  .string()
  .max(200)
  .regex(/^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._:/-]+$/)
export type ModelItem = { key: string; name: string; contextWindow: number }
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
