import { design } from '../plugins/studio/contract.ts'
import { z } from 'zod'
import type { PageTool } from '../shared/plugins.ts'

// The worker never supplies a project, run, session or permission.
export type PageCall = { type: 'page-tool'; task: number; tool: PageTool | 'orbit_mcp'; args: unknown }
export type PageReply = { type: 'page-result'; task: number; result?: string; error?: string }
export type PageBridge = {
  connector?: () => Promise<string>
  tools: PageTool[]
  invoke: (call: PageCall) => string
}

const uuid = z.string().uuid()
const name = z
  .string()
  .trim()
  .min(1)
  .max(72)
  .regex(/^[^\p{Cc}]+$/u)
const key = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/)
const existing = { id: uuid, revision: uuid }
const offset = z.int().min(0).optional()
export const query = z.union([
  z.strictObject({ source: z.union([uuid, z.literal('home')]) }),
  z.strictObject({ id: uuid.optional(), offset }),
  z.strictObject({ id: uuid, actions: z.literal(true) }),
  z.strictObject({ search: z.string().trim().min(1).max(120), offset }),
  z.strictObject({ app: key, action: key, offset }),
])
export const mutation = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('design'), ...design }),
  z.strictObject({ op: z.literal('board'), app: key, name, columns: z.array(name).min(2).max(6) }),
  z.strictObject({ op: z.literal('create'), app: key, action: key, name }),
  z.strictObject({ op: z.literal('apply'), ...existing, operation: key, input: z.json() }),
  z.strictObject({ op: z.literal('rename'), ...existing, name }),
  z.strictObject({
    op: z.literal('item'),
    ...existing,
    item: uuid.optional(),
    title: z.string().trim().min(1).max(240),
    column: z.int().min(0).max(5),
  }),
])
