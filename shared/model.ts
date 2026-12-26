import { z } from 'zod'
import { nextWeekly, weeklyClock } from './weekly-clock.ts'
import { messageImages } from './message-images.ts'
import {
  executionFields,
  type EngineId,
  policyCommands,
  type HostPolicy,
  type Override,
} from './preferences.ts'
import { codingTools, pageAccess, type PageAccess, type CodingTool } from './plugins.ts'
import { modelKey, thinkingLevel, type Thinking, type AccountUsage, type SessionUsage } from './pi.ts'

import { agentCommands } from './agents.ts'
import { eventCommands } from './events.ts'
import { name, appKey, type ThingRef, type ThingItems } from './thing.ts'
import { pluginPackage } from '../plugins/records/contract.ts'
import { studioCommands } from '../plugins/studio/contract.ts'
import { schemas } from '../plugins/generated/contract.ts'
export type { BoardItem } from '../plugins/boards/contract.ts'
const id = z.string().uuid()
export const roomLimit = 6
const roster = z
  .array(id)
  .min(2)
  .max(roomLimit)
  .refine((ids) => new Set(ids).size === ids.length)
const nullableName = name.nullable()
export const messageLimit = 12000
const text = z.string().trim().max(messageLimit)
const prompt = text.min(1)
export const steering = z.strictObject({
  id,
  thread: id,
  request: id,
  prompt,
  queued: z.strictObject({ id, revision: id }).optional(),
})
export type Steering = z.infer<typeof steering>
export type Direction = {
  request: string
  prompt: string
  queued?: string
  status: 'unconfirmed' | 'accepted' | 'refused' | 'unanswered'
  // Only present when Durable completed an answer before placing this input.
  priorReply?: string
}
export type DirectionResult = Pick<Direction, 'request' | 'priorReply'> & {
  status: Exclude<Direction['status'], 'unconfirmed'>
}
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const scheduleOptions = {
  checkSeconds: z.number().int().min(1).max(120).optional(),
  freshSession: z.boolean().optional(),
}
export const schedule = z.discriminatedUnion('kind', [
  z.strictObject({
    ...scheduleOptions,
    kind: z.literal('cron'),
    expression: z
      .string()
      .trim()
      .max(128)
      .refine((value) => !!weeklyClock(value)),
    graceMinutes: z.number().int().min(1).max(10080),
  }),
  z.strictObject({ ...scheduleOptions, kind: z.literal('manual') }),
  z.strictObject({
    ...scheduleOptions,
    kind: z.literal('once'),
    at: z.number().int().positive().max(8640000000000000),
  }),
  z.strictObject({ ...scheduleOptions, kind: z.literal('daily'), at: time }),
  z.strictObject({ ...scheduleOptions, kind: z.literal('weekdays'), at: time }),
  z.strictObject({
    ...scheduleOptions,
    kind: z.literal('weekly'),
    at: time,
    day: z.number().int().min(0).max(6),
  }),
])
export type Schedule = z.infer<typeof schedule>
const automation = z.strictObject({
  type: z.literal('automation.save'),
  id: id.optional(),
  name,
  thread: id,
  prompt,
  schedule,
  approval: z.boolean(),
})
// Presets are stable glyph / palette pairs. Uploaded artwork is normalized in the client.
const icon = z
  .string()
  .max(65536)
  .regex(/^(?:(?:[0-9]|1[0-7]):[0-9]|data:image\/png;base64,[A-Za-z0-9+/]+={0,2})$/)
  .nullable()
  .optional()
const botIcon = z.union([icon, z.string().regex(/^crew:[0-8]$/)])
const membership = {
  instructions: text.optional(),
  group: nullableName,
  packs: z.array(name).max(12).default([]),
  icon,
}
const profile = { name, role: prompt, project: nullableName }
export const proposalBatch = z
  .array(z.strictObject({ ...profile, role: prompt.max(3000), project: nullableName.default(null) }))
  .min(1)
  .max(6)
export type BotOffer = z.infer<typeof proposalBatch>[number] & {
  id: string
  run: string
  icon: string
  status: 'pending' | 'created' | 'dismissed'
  bot: string | null
}
export { codingTools, type CodingTool }
export type WorkPage = ThingRef
export type AppView = {
  definition: ProjectApp['actions'][number]
  live: boolean
  items: ThingItems
}
export type PageContent = WorkPage & AppView & { references?: import('../plugins/records/values.ts').Links }

export const projectApp = z.strictObject({
  version: z.literal(1),
  id: appKey,
  name,
  actions: z
    .array(z.discriminatedUnion('kind', schemas))
    .min(1)
    .max(16)
    .refine((actions) => new Set(actions.map((a) => a.id)).size === actions.length),
})
export type ProjectApp = z.infer<typeof projectApp>
const approve = z.string().regex(/^[0-9a-f]{64}$/)
const installed = { project: name, id: appKey, current: z.int().positive() }
export const messageSend = z.strictObject({
  type: z.literal('message.send'),
  thread: id,
  prompt,
  images: messageImages.optional(),
  request: id,
  nativeApp: name.max(60).optional(),
  recipients: z.array(id).min(1).max(roomLimit).optional(),
  roomRevision: id.optional(),
})

export const command = z.discriminatedUnion('type', [
  ...eventCommands,
  ...studioCommands,
  ...agentCommands,
  z.strictObject({
    type: z.literal('studio.generate'),
    adapt: z.boolean().optional(),
    verify: z.boolean().optional(),
    repair: z.uuid().optional(),
    screen: z.boolean().optional(),
    parent: z.uuid().optional(),
    request: id,
    project: name,
    thread: id,
    prompt: z.string().trim().min(1).max(4000),
    app: appKey.optional(),
  }),
  ...policyCommands,
  z.strictObject({ type: z.literal('trash.restore'), id, revision: id }),
  z.strictObject({ type: z.literal('trash.purge'), id, revision: id }),
  z.strictObject({ type: z.literal('session.archive'), id, archived: z.boolean() }),
  z.strictObject({ type: z.literal('run.delegate'), id, thread: id, prompt, request: id }),
  z.strictObject({
    type: z.literal('plugin.install'),
    project: name,
    manifest: pluginPackage,
    createPage: z.literal(true).optional(),
    current: z.int().nonnegative(),
    approve,
  }),
  z.strictObject({
    type: z.literal('plugin.access'),
    ...installed,
    revision: z.string().min(1).max(64),
    access: z.enum(['inherit', 'off', 'read', 'edit']),
    operations: z.array(appKey).max(48).optional(),
  }),
  z.strictObject({ type: z.literal('plugin.disable'), ...installed }),
  z.strictObject({ type: z.literal('plugin.restore'), ...installed, version: z.int().positive(), approve }),
  z.strictObject({ type: z.literal('project.pageAccess'), project: name, access: z.enum(pageAccess) }),
  z.strictObject({
    type: z.literal('project.tools'),
    project: name,
    enabled: z
      .array(z.enum(codingTools))
      .max(4)
      .refine((a) => new Set(a).size === a.length),
  }),
  z.strictObject({ type: z.literal('page.create'), project: name, app: appKey, action: appKey, name }),
  z.strictObject({ type: z.literal('page.apply'), id, revision: id, operation: appKey, input: z.json() }),
  z.strictObject({ type: z.literal('page.rename'), id, revision: id, name }),
  z.strictObject({ type: z.literal('page.remove'), id, revision: id }),
  z.strictObject({
    type: z.literal('page.item'),
    id,
    revision: id,
    item: id,
    title: z.string().trim().min(1).max(240),
    column: z.int().min(0).max(5),
  }),
  z.strictObject({ type: z.literal('page.drop'), id, revision: id, item: id }),
  z.strictObject({ type: z.literal('app.install'), project: name, manifest: projectApp }),
  z.strictObject({ type: z.literal('app.remove'), project: name, app: appKey }),
  z.strictObject({
    type: z.literal('app.run'),
    project: name,
    app: appKey,
    action: appKey,
    thread: id,
    request: id,
    input: text.max(5000).default(''),
  }),
  z.strictObject({ type: z.literal('room.add'), name, members: roster }),
  z.strictObject({ type: z.literal('room.edit'), id, name, members: roster, revision: id }),
  z.strictObject({ type: z.literal('room.archive'), id, archived: z.boolean(), revision: id }),
  z.strictObject({ type: z.literal('room.stop'), round: id }),
  z.strictObject({ type: z.literal('session.add'), name: name.optional(), project: nullableName.optional() }),
  z.strictObject({
    type: z.literal('model.pick'),
    id,
    model: modelKey.nullable(),
    thinking: thinkingLevel.nullable().optional(),
  }),
  z.strictObject({ type: z.literal('settings.continue'), enabled: z.boolean() }),
  z.strictObject({ type: z.literal('settings.intelligence'), enabled: z.boolean() }),
  z.strictObject({ type: z.literal('global.save'), instructions: text }),
  z.strictObject({ type: z.literal('group.add'), id: name, parent: nullableName, instructions: text }),
  z.strictObject({ type: z.literal('group.edit'), id: name, instructions: text, parent: nullableName }),
  z.strictObject({ type: z.literal('pack.save'), id: name, instructions: prompt }),
  z.strictObject({
    type: z.literal('project.add'),
    id: name,
    folder: z.string().trim().min(1).max(4096),
    ...membership,
  }),
  z.strictObject({ type: z.literal('project.icon'), id: name, icon: icon.unwrap() }),
  z.strictObject({ type: z.literal('project.move'), id: name, group: nullableName }),
  z.strictObject({
    type: z.literal('project.relocate'),
    id: name,
    folder: z.string().trim().min(1).max(4096),
  }),
  z.strictObject({ type: z.literal('project.prune'), id: name }),
  z.strictObject({ type: z.literal('project.edit'), id: name, ...membership }),
  z.strictObject({ type: z.literal('staff.add'), ...executionFields, ...profile, icon: botIcon }),
  z.strictObject({
    type: z.literal('offer.accept'),
    id,
    edit: z.strictObject({ ...executionFields, ...profile, icon: botIcon }).optional(),
  }),
  z.strictObject({ type: z.literal('offer.dismiss'), id }),
  z.strictObject({
    type: z.literal('staff.edit'),
    ...executionFields,
    id,
    name,
    role: prompt,
    icon: botIcon,
  }),
  z.strictObject({ type: z.literal('staff.archive'), id, archived: z.boolean() }),
  z.strictObject({ type: z.literal('thread.pause'), id, paused: z.boolean() }),
  z.strictObject({
    type: z.literal('project.session'),
    fork: id.optional(),
    name: name.optional(),
    project: name,
    engine: executionFields.engine,
  }),
  z.strictObject({ type: z.literal('project.renameChat'), id, name }),
  messageSend,
  automation,
  z.strictObject({ type: z.literal('automation.archive'), id, archived: z.boolean() }),
  z.strictObject({ type: z.literal('automation.pause'), id, paused: z.boolean() }),
  z.strictObject({ type: z.literal('automation.run'), id, request: id }),
  z.strictObject({
    type: z.literal('run.review'),
    id,
    decision: z.enum(['approve', 'reject']),
    revision: id,
  }),
  z.strictObject({ type: z.literal('queue.defer'), id, reset: z.int().positive() }),
  z.strictObject({ type: z.literal('queue.hold'), id, revision: id }),
  z.strictObject({ type: z.literal('queue.edit'), id, revision: id, prompt }),
  z.strictObject({ type: z.literal('queue.remove'), id, revision: id }),
  z.strictObject({ type: z.literal('run.cancel'), id }),
  z.strictObject({ type: z.literal('run.read'), id }),
])
export type Command = z.infer<typeof command>
export type AutomationInput = z.infer<typeof automation>
export type Group = { id: string; instructions: string; parent: string | null }
export type Pack = Pick<Group, 'id' | 'instructions'>
export type Project = {
  instructions?: string | null
  policy?: Override
  codingTools?: CodingTool[]
  pageAccess?: PageAccess
  icon?: string | null
  id: string
  folder: string
  group_id: string | null
  packs: string[]
}
export type Thread = {
  cliFork?: boolean
  browserProfile?: import('./browser.ts').ProfileName
  policy?: Override
  main?: number
  model?: string | null
  thinking?: Thinking | null
  id: string
  icon?: string | null
  untitled?: number
  kind: 'staff' | 'project' | 'room'
  members?: string[]
  roomRevision?: string
  name: string
  role: string
  project: string | null
  paused: number
  archived: number
}
export type Automation = {
  id: string
  thread: string
  name: string
  prompt: string
  schedule: Schedule
  archived?: number
  approval: number
  paused: number
  due: number | null
  skipped_at?: number | null
  skip_reason?: 'expired' | 'pending' | null
}
export type Phase =
  'approval' | 'queued' | 'starting' | 'running' | 'done' | 'failed' | 'cancelled' | 'rejected' | 'uncertain'
export type AlertRun = Pick<Run, 'id' | 'thread' | 'title' | 'prompt' | 'phase' | 'automation' | 'resume_at'>
export type ThreadPreview = Pick<Run, 'thread' | 'created' | 'phase' | 'prompt' | 'title'>
export type Run = {
  activity?: ToolSummary
  directions?: Direction[]
  // Ordinary chat only: -1 removed, 0 not editable, 1 waiting, 2 held for editing.
  queue_item?: number
  imageSlots?: number[]
  engine?: EngineId | null
  computer?: 'agent' | 'cua' | null
  isolated?: 'event' | 'studio' | null
  connector?: number
  parent_run?: string | null
  depth?: number
  round_id?: string | null
  speaker?: string | null
  speaker_name?: string | null
  offers?: BotOffer[]
  model?: string | null
  thinking?: Thinking | null
  resume_at?: number | null
  started?: number | null
  attempts?: number
  id: string
  thread: string
  automation: string | null
  title: string | null
  native_app: string | null
  created: number
  finished: number | null
  phase: Phase
  prompt: string
  result: string | null
  unread: number
  revision: string
  context: string
}
export type Layer = { label: string; instructions: string }
export type HostTools = {
  platform?: string
  localShell?: boolean
  canEnableShell?: boolean
  engines?: EngineId[]
  geist?: EngineId[]
  cua: string | null
  chrome: boolean
  cuaReady?: boolean
  accessibility?: boolean | null
  screen?: boolean | null
}
// An offset is relative to the last frame delivered on this connection, in UTF-16 units.
export type ProgressFrame = Progress & { offset?: number }
export type ToolActivity = {
  testRunner?: string
  sequence: number
  name: string
  state: 'active' | 'ended' | 'error' | 'interrupted'
}
export type ToolSummary = { actions: number; calls: ToolActivity[]; errors?: number; interrupted?: number }
export type Progress = {
  calls?: ToolActivity[]
  errors?: number
  interrupted?: number
  text: string
  tool: string | null
  actions: number
  tasks?: import('./tasks.ts').Task[]
}
export type FileListView = { entries: { name: string; folder: boolean }[]; truncated: boolean }
export type View = {
  reviews?: string[]
  questions?: import('./interaction.ts').PendingQuestion[]
  steerable?: string[]
  policy?: HostPolicy
  release?: { version: string; revision: string }
  autoContinue?: boolean
  intelligence?: boolean
  usage?: Record<string, SessionUsage>
  quota?: AccountUsage
  mode: 'offline' | 'preview' | 'pi'
  tools?: HostTools
  projectChanges?: boolean
  webUrl?: string
  serveUrl?: string
  earlier: boolean
  global: string
  groups: Group[]
  packs: Pack[]
  appIcons?: Record<string, string>
  studioRevision?: string
  pages?: WorkPage[]
  trash?: (WorkPage & { removed: number })[]
  homeProject?: string
  projects: Project[]
  threads: Thread[]
  latest?: ThreadPreview[]
  completed?: AlertRun[]
  automations: Automation[]
  runs: Run[]
}
export function layers(state: Pick<View, 'groups' | 'global' | 'packs'>, project?: Project): Layer[] {
  const result: Layer[] = []
  const seen = new Set<string>()
  let group = project?.group_id
  while (group) {
    const match = state.groups.find((row) => row.id === group)
    if (!match || seen.has(group)) throw new Error('그룹 연결을 확인하세요.')
    seen.add(group)
    result.unshift({ label: match.id, instructions: match.instructions })
    group = match.parent
  }
  if (state.global) result.unshift({ label: '전체', instructions: state.global })
  for (const pack of project?.packs ?? []) {
    const match = state.packs.find((row) => row.id === pack)
    if (!match) throw new Error('공유 규칙을 찾을 수 없습니다.')
    result.push({ label: '규칙 · ' + pack, instructions: match.instructions })
  }
  if (project?.instructions)
    result.push({ label: '프로젝트 · ' + project.id, instructions: project.instructions })
  return result
}

const weekday = new Intl.DateTimeFormat('ko-KR', { weekday: 'long', timeZone: 'Asia/Seoul' })
export const dayNames = Array.from({ length: 7 }, (_, i) => weekday.format(Date.UTC(2023, 0, 1 + i)))
export const formatKST = (timestamp: number) =>
  new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(timestamp)

export function repeatLabel(s: Schedule) {
  switch (s.kind) {
    case 'cron':
      return 'KST · ' + s.expression
    case 'manual':
      return '수동'
    case 'once':
      return formatKST(s.at) + ' 한 번'
    case 'weekdays':
      return '평일 ' + s.at
    case 'daily':
      return '매일 ' + s.at
    case 'weekly':
      return '매주 ' + dayNames[s.day] + ' ' + s.at
  }
}

// Orbit's schedule clock is KST, independent of the browser and host time zones.
export function nextDue(s: Schedule, now: number): number | null {
  if (s.kind === 'cron') return nextWeekly(s.expression, now)
  if (s.kind === 'manual') return null
  if (s.kind === 'once') return s.at > now ? s.at : null
  const offset = 9 * 3600_000
  const local = new Date(now + offset)
  const [hour, minute] = s.at.split(':').map(Number)
  local.setUTCHours(hour, minute, 0, 0)
  if (local.getTime() - offset <= now) local.setUTCDate(local.getUTCDate() + 1)
  if (s.kind === 'weekly') local.setUTCDate(local.getUTCDate() + ((s.day - local.getUTCDay() + 7) % 7))
  if (s.kind === 'weekdays' && [0, 6].includes(local.getUTCDay())) {
    local.setUTCDate(local.getUTCDate() + (local.getUTCDay() === 6 ? 2 : 1))
  }
  return local.getTime() - offset
}

export const phaseLabels: Record<Phase, string> = {
  approval: '승인 대기',
  queued: '대기 중',
  starting: '연결 중',
  running: '실행 중',
  done: '완료',
  failed: '실패',
  cancelled: '취소',
  rejected: '거절됨',
  uncertain: '결과 확인 필요',
}
export const active = (phase: Phase) => phase === 'starting' || phase === 'running'
export const pending = (phase: Phase) => phase === 'approval' || phase === 'queued' || active(phase)
