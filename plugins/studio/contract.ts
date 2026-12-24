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
// CSP sources must be exact public HTTPS origins, not patterns, paths or IP literals.
export const resourceOrigin = z
  .string()
  .max(253)
  .regex(/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/)
  .refine((s) => !/[.](local|localhost|internal|lan|home|arpa|invalid|test)$/.test(s))
const method = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9-]{0,35}$/),
  description: z.string().trim().min(1).max(320),
  body: z.string().trim().min(1).max(16384),
  agent: z.boolean().optional(),
  background: z.boolean().optional(),
})
export const packageSource = z
  .string()
  .max(200)
  .regex(
    /^(?:npm:(?:@[a-z0-9][a-z0-9_-]*\/)?[a-z0-9][a-z0-9._-]*(?:@\d+\.\d+\.\d+)?|github:[\w-]+\/[\w-][\w.-]*(?:#[\w-][\w.-]*)?)$/,
  )
export const marketplace = z.strictObject({
  sdk: z.literal('orbit-catalog/1'),
  name,
  apps: z
    .array(
      z.strictObject({
        source: packageSource,
        name,
        description: z.string().max(240),
        icon: z.enum(symbols).optional(),
      }),
    )
    .max(100)
    .refine((items) => new Set(items.map((a) => a.source)).size === items.length),
})
export type Marketplace = z.infer<typeof marketplace>
const dependency = z
  .string()
  .max(190)
  .regex(
    /^(?:@[a-z0-9][a-z0-9_-]*\/)?[a-z0-9][a-z0-9._-]*@\d+\.\d+\.\d+\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.(?:js|css)$/,
  )
export const cdn = 'https://cdn.jsdelivr.net'
const selector = z.string().trim().min(1).max(140)
const step = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('fill'), selector, value: z.string().max(300) }),
  z.strictObject({ op: z.literal('click'), selector }),
  z.strictObject({ op: z.literal('reload') }),
  z.strictObject({ op: z.literal('expect'), selector, text: z.string().trim().min(1).max(300) }),
])
export const scenarios = z
  .array(
    z.strictObject({
      name,
      steps: z
        .array(step)
        .min(2)
        .max(14)
        .refine(
          (s) =>
            s.at(-1)?.op === 'expect' &&
            s.some((t) => t.op === 'click' || t.op === 'fill') &&
            s.filter((t) => t.op === 'reload').length <= 1,
        ),
    }),
  )
  .max(4)
  .refine((s) => JSON.stringify(s).length <= 8192)
export type Scenario = z.infer<typeof scenarios>[number]
export const capabilities = z.strictObject({
  scenarios: scenarios.optional(),
  dependencies: z.array(dependency).max(8).optional(),
  origins: z
    .array(resourceOrigin)
    .max(12)
    .refine((a) => new Set(a).size === a.length)
    .optional(),
  methods: z
    .array(method)
    .max(12)
    .refine((a) => new Set(a.map((m) => m.id)).size === a.length && JSON.stringify(a).length <= 49152)
    .optional(),
})
export type Capabilities = z.infer<typeof capabilities>
export const design = {
  name,
  html: source,
  icon: z.enum(symbols).optional(),
  parent: z.uuid().optional(),
  ...capabilities.shape,
}
export const appBundle = z.strictObject({
  sdk: z.literal('orbit-app/1'),
  name,
  html: source,
  icon: design.icon,
  ...capabilities.shape,
})
export const installation = z
  .strictObject({
    summary: z.string().trim().min(1).max(1200),
    settings: z.record(z.string(), z.json()),
    initial: z.record(z.string(), z.json()),
    html: source.optional(),
  })
  .refine((v) => JSON.stringify([v.settings, v.initial]).length <= 32768)
export type Installation = z.infer<typeof installation>
export const invoke = z.strictObject({
  type: z.literal('studio.invoke'),
  id: z.uuid(),
  revision: z.uuid(),
  release: z.uuid(),
  method: method.shape.id,
  input: z.json(),
})
const rowKey = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,47}$/)
const rowValue = z.union([z.string().max(4096), z.number(), z.boolean(), z.null()])
const fields = z
  .record(rowKey, rowValue)
  .refine((v) => !Object.hasOwn(v, 'id') && Object.keys(v).length > 0 && Object.keys(v).length <= 64)
export const rowQuery = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('insert'), values: fields }),
  z.strictObject({ op: z.literal('update'), id: z.uuid(), values: fields }),
  z.strictObject({ op: z.literal('remove'), id: z.uuid() }),
  z.strictObject({
    op: z.literal('list'),
    where: z.record(rowKey, rowValue).optional(),
    search: z.string().max(120).optional(),
    order: rowKey.optional(),
    desc: z.boolean().optional(),
    sum: rowKey.optional(),
    offset: z.int().min(0).max(100000).optional(),
    limit: z.int().min(1).max(100).optional(),
  }),
])
export const rowsCommand = z.strictObject({
  type: z.literal('studio.rows'),
  id: z.uuid(),
  revision: z.uuid(),
  release: z.uuid(),
  table: rowKey,
  query: rowQuery,
})
export const studioCommands = [
  rowsCommand,
  invoke,
  z.strictObject({
    type: z.literal('studio.channel'),
    project: name,
    source: packageSource,
    catalog: marketplace.nullable(),
  }),
  z.strictObject({ type: z.literal('studio.archive'), project: name, release: z.uuid() }),
  z.strictObject({ type: z.literal('studio.restore'), project: name, release: z.uuid(), token: z.uuid() }),
  z.strictObject({ type: z.literal('studio.purge'), project: name, release: z.uuid(), token: z.uuid() }),
  z.strictObject({ type: z.literal('studio.install'), project: name, plan: z.uuid() }),
  z.strictObject({ type: z.literal('studio.discard'), project: name, plan: z.uuid() }),
  z.strictObject({
    type: z.literal('studio.network'),
    project: name,
    page: z.uuid().optional(),
    release: z.uuid(),
    origin: resourceOrigin,
    allow: z.boolean(),
  }),
  z.strictObject({
    type: z.literal('studio.import'),
    project: name,
    bundle: appBundle,
    source: packageSource.optional(),
    parent: z.uuid().optional(),
  }),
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
export type Design = Capabilities & {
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
  channels: Record<string, Marketplace>
  sources: Record<string, { id: string; name: string; version: string }>
  checks: Record<
    string,
    {
      report?: {
        status: 'passed' | 'failed' | 'unavailable' | 'partial'
        scenarios?: string[]
        regressions?: number
        screens?: { width: number; dark: boolean; issues: string[]; image: string }[]
        reloaded?: boolean
        errors: string[]
        controls: number
        limited: boolean
      }
      repair?: string
    }
  >
  archived: { app: string; action: string; token: string }[]
  used: Record<string, string[]>
  installations: Record<string, string[]>
  workers: { page: string; release: string; method: string; description: string }[]
  network: string[]
  setup?: Installation
  plans: (Installation & { id: string; release: string; name: string })[]
  releases: AppRelease[]
  drafts: Design[]
  bindings: Record<string, string>
}
