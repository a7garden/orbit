import { z } from 'zod'

export const question = z.strictObject({
  kind: z.enum(['tool', 'confirm', 'select', 'input', 'editor']),
  title: z.string().min(1).max(240),
  detail: z.string().max(4000).optional(),
  choices: z.array(z.string().max(500)).max(100).optional(),
})
export type Question = z.infer<typeof question>
export type PendingQuestion = Question & { id: string; run: string; thread: string; expires: number }
export type Ask = (question: Question, signal: AbortSignal) => Promise<string | null>
