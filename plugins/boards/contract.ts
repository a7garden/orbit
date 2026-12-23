import { z } from 'zod'
import { actionFields, name } from '../../shared/thing.ts'
export const kinds = [
  z.strictObject({
    ...actionFields,
    kind: z.literal('board'),
    columns: z
      .array(name)
      .min(2)
      .max(6)
      .refine((a) => new Set(a).size === a.length),
  }),
] as const
export type BoardItem = { id: string; title: string; column: number }
