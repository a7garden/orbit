import { z } from 'zod'
import { appKey, name } from './thing.ts'

export const triggers = {
  'page.created': '페이지 생성',
  'page.changed': '항목 변경',
  'page.renamed': '페이지 이름 변경',
  'page.removed': '페이지 삭제',
  'message.received': '메시지 접수',
  'run.done': '작업 완료',
  'run.failed': '작업 실패',
  'agent.done': '외부 에이전트 완료',
  'agent.failed': '외부 에이전트 실패',
  'plugin.install': '플러그인 설치·변경',
  'plugin.restore': '플러그인 복원',
  'plugin.disable': '플러그인 비활성화',
} as const
export type Topic = keyof typeof triggers
const id = z.string().uuid()
const scalar = z.union([z.string().max(240), z.number(), z.boolean()])
const field = appKey.refine((k) => k !== 'id' && !Object.hasOwn(Object.prototype, k))
export const rule = z
  .strictObject({
    name,
    topic: z.enum(Object.keys(triggers) as Topic[]),
    app: appKey.optional(),
    action: appKey.optional(),
    operation: appKey.optional(),
    page: id.optional(),
    thread: id.optional(),
    when: z.strictObject({ field, equals: scalar }).optional(),
    effect: z.discriminatedUnion('type', [
      z.strictObject({ type: z.literal('plugin'), page: id, method: appKey, release: id }),
      z.strictObject({
        type: z.literal('bot'),
        thread: id,
        prompt: z.string().trim().min(1).max(4000),
        approval: z.boolean(),
      }),
      z.strictObject({
        type: z.literal('append'),
        page: id,
        values: z.record(field, scalar),
        copy: z.record(field, field).optional(),
      }),
    ]),
  })
  .refine(
    (r) =>
      (!r.when && !r.operation && !(r.effect.type === 'append' && r.effect.copy)) ||
      r.topic === 'page.changed',
    'Field matching requires a changed item',
  )
export type Rule = z.infer<typeof rule>
export type Subscription = {
  id: string
  revision: string
  enabled: boolean
  rule: Rule
  last?: string
  at?: number
}
export type ProjectEvent = {
  seq: number
  at: number
  project: string
  topic: string
  actor: string
  subject: string
  app?: string
  action?: string
  operation?: string
  thread?: string
  revision?: string
  cause?: number
}
export const eventCommands = [
  z.strictObject({ type: z.literal('rule.add'), project: name, request: id, rule }),
  z.strictObject({ type: z.literal('rule.toggle'), project: name, id, revision: id, enabled: z.boolean() }),
  z.strictObject({ type: z.literal('rule.remove'), project: name, id, revision: id }),
] as const
