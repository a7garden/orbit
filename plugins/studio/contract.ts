import { z } from 'zod'
import { actionFields, appKey, name } from '../../shared/thing.ts'
export const kinds = [
  z.strictObject({ ...actionFields, kind: z.literal('canvas') }),
  z.strictObject({
    ...actionFields,
    kind: z.literal('extension'),
    extension: appKey,
    version: z.int().positive(),
    html: z.string().min(1).max(131072),
  }),
] as const
export const source = z
  .string()
  .trim()
  .min(1)
  .max(65536)
  .refine((s) => new TextEncoder().encode(JSON.stringify(s)).length <= 196608)
export const design = { name, html: source, parent: z.uuid().optional() }
export const studioCommands = [
  z.strictObject({ type: z.literal('studio.publish'), project: name, ...design, draft: z.uuid().optional() }),
  z.strictObject({ type: z.literal('studio.dismiss'), project: name, draft: z.uuid() }),
  z.strictObject({ type: z.literal('studio.open'), project: name, release: z.uuid(), name }),
  z.strictObject({
    type: z.literal('studio.bind'),
    project: name,
    page: z.uuid().optional(),
    release: z.uuid().nullable(),
    previous: z.uuid().nullable(),
  }),
] as const
export type Design = { id: string; name: string; parent: string | null; html: string; created: number }
export type Library = { releases: Omit<Design, 'html'>[]; drafts: Design[]; bindings: Record<string, string> }
