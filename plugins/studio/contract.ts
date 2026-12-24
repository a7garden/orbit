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
export const symbols = [
  'board',
  'chat',
  'clock',
  'review',
  'chart',
  'date',
  'note',
  'orbit',
  'photo',
  'layers',
  'spark',
  'cube',
] as const
export const design = { name, html: source, icon: z.enum(symbols).optional(), parent: z.uuid().optional() }
export const studioCommands = [
  z.strictObject({
    type: z.literal('studio.save'),
    project: name,
    page: z.uuid().optional(),
    release: z.uuid(),
    revision: z.uuid().nullable(),
    value: z.record(z.string(), z.json()),
  }),
  z.strictObject({
    type: z.literal('studio.publish'),
    project: name,
    ...design,
    draft: z.uuid().optional(),
    copy: z.boolean().optional(),
  }),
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
export type Design = {
  icon?: string | null
  id: string
  name: string
  parent: string | null
  html: string
  created: number
}
export type AppRelease = Omit<Design, 'html'> & { app: string; action: string; provider: string }
export type LocalState = { value: Record<string, z.util.JSONType>; revision: string | null }
export type Library = {
  request?: { id: string; phase: string; prompt: string; error?: string }
  local: LocalState
  releases: AppRelease[]
  drafts: Design[]
  bindings: Record<string, string>
}
