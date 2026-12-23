import { z } from 'zod'
import { actionFields } from '../../shared/thing.ts'
export const kinds = [
  z.strictObject({ ...actionFields, kind: z.literal('threads') }),
  z.strictObject({ ...actionFields, kind: z.literal('runs'), limit: z.int().min(1).max(100).default(20) }),
  z.strictObject({
    ...actionFields,
    kind: z.literal('prompt'),
    instructions: z.string().trim().min(1).max(6000),
  }),
] as const
