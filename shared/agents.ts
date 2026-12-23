import { z } from 'zod'
import { name } from './thing.ts'
export const providers = ['pi', 'claude', 'codex'] as const
export type Provider = (typeof providers)[number]
const id = z.string().uuid()
const job = { project: name, id, revision: id }
export const agentCommands = [
  z
    .strictObject({
      type: z.literal('agent.delegate'),
      request: id,
      project: name,
      agent: z.enum(providers),
      prompt: z.string().trim().min(1).max(12000),
      page: id.optional(),
      pageRevision: id.optional(),
      resume: id.optional(),
      source: id.optional(),
      interactive: z.boolean().optional(),
    })
    .refine(
      (c) =>
        !!c.page === !!c.pageRevision &&
        !(c.resume && c.source) &&
        !(c.interactive && (c.page || c.resume || c.source)),
    ),
  z.strictObject({ type: z.literal('agent.start'), ...job, lease: id }),
  z.strictObject({
    type: z.literal('agent.finish'),
    id,
    project: name,
    lease: id,
    code: z.int().min(0).max(255),
    session: id.optional(),
    result: z.string().max(32000).optional(),
  }),
  z.strictObject({ type: z.literal('agent.cancel'), ...job }),
  z.strictObject({ type: z.literal('agent.detach'), ...job }),
  z.strictObject({ type: z.literal('agent.forward'), ...job, thread: id, request: id }),
] as const
export const jobLabels = {
  queued: '터미널 대기',
  running: '실행 중',
  stopping: '중단 요청',
  cancelled: '취소',
  done: '완료',
  failed: '실패',
  uncertain: '연결 확인 필요',
} as const
export type AgentJob = {
  id: string
  agent: Provider
  project: string
  phase: keyof typeof jobLabels
  created: number
  started: number | null
  finished: number | null
  revision: string
  session: string | null
  code: number | null
  prompt: string
  result: string | null
  interactive: number
  page: string | null
  pageRevision: string | null
  source: string | null
  resume: string | null
}
