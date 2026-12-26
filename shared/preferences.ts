import { z } from 'zod'
import { codingTools, type CodingTool } from './plugin-host.ts'
import { modelKey } from './pi.ts'
import { name } from './thing.ts'
import type { Thread, View } from './model.ts'

export const engines = z.enum(['orbit', 'pi', 'claude', 'codex', 'gemini', 'opencode', 'cursor'])
export type EngineId = z.infer<typeof engines>
export const engineNames: Record<EngineId, string> = {
  orbit: 'Orbit · Pi Durable',
  pi: 'Pi CLI',
  claude: 'Claude Code',
  codex: 'Codex',
  gemini: 'Gemini CLI',
  opencode: 'OpenCode',
  cursor: 'Cursor Agent',
}
export const computer = z.enum(['cua', 'agent', 'off'])
export const executionFields = {
  engine: engines.nullable().optional(),
  computer: computer.nullable().optional(),
}
const surface = z.enum(['chat', 'terminal'])
export type Surface = z.infer<typeof surface>
const tools = z
  .array(z.enum(codingTools))
  .max(codingTools.length)
  .refine((v) => new Set(v).size === v.length)
export const maxParallel = 10
export const hostPolicy = z.strictObject({
  engine: engines.optional(),
  computer: computer.optional(),
  onboarded: z.boolean().optional(),
  surface: surface,
  agentSurfaces: z.partialRecord(engines, surface).optional(),
  reopen: z.enum(['last', 'default', 'ask']),
  model: modelKey.nullable(),
  tools: tools,
  parallel: z.int().min(1).max(maxParallel),
  terminalLimit: z.int().min(1).max(32),
  delegation: z.int().min(0).max(4),
  awake: z.boolean(),
  idleSeconds: z.int().min(0).max(600),
  keepDays: z.int().min(0).max(3650),
  backupGB: z.int().min(0).max(1024),
  backupDays: z.union([z.literal(0), z.literal(1), z.literal(7)]),
  requireApproval: z.boolean(),
  autoTitle: z.boolean(),
})
export type HostPolicy = z.infer<typeof hostPolicy>
export const defaults = hostPolicy.parse({
  surface: 'chat',
  reopen: 'last',
  model: null,
  tools: [...codingTools],
  parallel: 3,
  terminalLimit: 8,
  delegation: 1,
  awake: false,
  idleSeconds: 60,
  backupDays: 0,
  keepDays: 0,
  backupGB: 0,
  requireApproval: false,
  autoTitle: true,
})
export const override = z.strictObject({
  ...executionFields,
  surface: surface.nullable().optional(),
  model: modelKey.nullable().optional(),
  tools: tools.nullable().optional(),
  browser: z.boolean().optional(),
  blockedSites: z
    .array(
      z
        .url({ protocol: /^https?$/ })
        .max(256)
        .refine((s) => new URL(s).origin === s),
    )
    .max(100)
    .optional(),
  native: z.boolean().optional(),
  pages: z.boolean().optional(),
  approve: z.boolean().optional(),
  confirmTools: z.boolean().optional(),
  externalApps: z.boolean().optional(),
  reviewFiles: z.boolean().optional(),
})
export type Override = z.infer<typeof override>
export const policyCommands = [
  z.strictObject({ type: z.literal('preferences.host'), patch: hostPolicy.partial() }),
  z.strictObject({
    type: z.literal('preferences.project'),
    project: name,
    patch: override.omit({ tools: true }),
  }),
  z.strictObject({
    type: z.literal('preferences.thread'),
    id: z.string().uuid(),
    patch: override.omit({ model: true }),
  }),
] as const

export function newAgentSurface(
  host: HostPolicy = defaults,
  project?: Override,
  engine = project?.engine ?? host.engine ?? 'orbit',
): Surface {
  return project?.surface ?? host.agentSurfaces?.[engine] ?? host.surface
}

export function resolvePolicy(
  host: HostPolicy,
  project?: Override,
  thread?: Override,
  projectTools?: CodingTool[],
) {
  const permit = (key: 'native' | 'browser' | 'pages') => project?.[key] !== false && thread?.[key] !== false
  return {
    engine: thread?.engine ?? project?.engine ?? host.engine ?? 'orbit',
    computer: thread?.computer ?? project?.computer ?? host.computer ?? 'cua',
    surface:
      thread?.surface ??
      newAgentSurface(host, project, thread?.engine ?? project?.engine ?? host.engine ?? 'orbit'),
    model: thread?.model ?? project?.model ?? host.model,
    tools: host.tools.filter((t) =>
      [projectTools, project?.tools, thread?.tools].every((list) => !list || list.includes(t)),
    ),
    blockedSites: [...new Set([...(project?.blockedSites ?? []), ...(thread?.blockedSites ?? [])])],
    native: permit('native'),
    browser: permit('browser'),
    pages: permit('pages'),
    approve: !!(project?.approve || thread?.approve),
    confirmTools: !!(project?.confirmTools || thread?.confirmTools),
    reviewFiles: project?.reviewFiles === true,
    externalApps: project?.externalApps === true && thread?.externalApps !== false,
  }
}
export function forThread(state: Pick<View, 'projects' | 'policy'>, thread: Thread) {
  const project = state.projects.find((p) => p.id === thread.project)
  return resolvePolicy(
    state.policy ?? defaults,
    project?.policy,
    { ...thread.policy, model: thread.model },
    project?.codingTools,
  )
}
export function openingSurface(
  state: Pick<View, 'projects' | 'policy'>,
  thread: Thread,
  last?: Surface | null,
  explicit?: Surface,
) {
  if (thread.archived) return 'chat'
  if (explicit) return explicit
  const mode = (state.policy ?? defaults).reopen
  if (mode === 'ask') return 'ask'
  return mode === 'last' && last ? last : forThread(state, thread).surface
}
export const searchQuery = z.strictObject({
  q: z.string().trim().max(180).default(''),
  thread: z.string().uuid().optional(),
  project: name.optional(),
  phase: z
    .enum([
      'queued',
      'approval',
      'starting',
      'running',
      'failed',
      'done',
      'cancelled',
      'rejected',
      'uncertain',
    ])
    .optional(),
  from: z.coerce.number().int().nonnegative().optional(),
  until: z.coerce.number().int().nonnegative().optional(),
  before: z.coerce.number().int().positive().optional(),
})
export type SearchQuery = z.infer<typeof searchQuery>
export type MessageHit = {
  id: string
  thread: string
  phase: string
  created: number
  snippet: string
  cursor: number
}
export type MessageResults = { hits: MessageHit[]; more: boolean }
