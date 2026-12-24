import { z } from 'zod'
import { tones } from '../../shared/ui.ts'
import { appKey, name, actionFields } from '../../shared/thing.ts'

const key = appKey.refine((k) => k !== 'id' && !Object.hasOwn(Object.prototype, k), 'Reserved field')
const field = { key, label: name }
const fields = z
  .array(
    z.discriminatedUnion('type', [
      z.strictObject({ ...field, type: z.literal('text') }),
      z.strictObject({ ...field, type: z.literal('reference'), target: appKey, display: key }),
      z.strictObject({ ...field, type: z.literal('number') }),
      z.strictObject({ ...field, type: z.literal('flag') }),
      z.strictObject({
        ...field,
        type: z.literal('choice'),
        options: z
          .array(name)
          .min(2)
          .max(12)
          .refine((a) => new Set(a).size === a.length, 'Duplicate choices'),
      }),
    ]),
  )
  .min(1)
  .max(8)
  .refine((a) => new Set(a.map((f) => f.key)).size === a.length, 'Duplicate keys')

// References use stable field keys, never labels, expressions or executable templates.
const condition = z.strictObject({ field: key, equals: z.union([name, z.boolean(), z.number()]) })
export type Condition = z.infer<typeof condition>
const block = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('form') }),
  z.strictObject({ type: z.literal('collection') }),
  z.strictObject({
    type: z.literal('progress'),
    label: name,
    when: condition,
  }),
  z.strictObject({
    type: z.enum(['notice', 'status']),
    text: z.string().trim().min(1).max(300),
    tone: z.enum(tones).optional(),
    when: condition.optional(),
  }),
  z.strictObject({
    type: z.literal('disclosure'),
    label: name,
    text: z.string().trim().min(1).max(2000),
    when: condition.optional(),
  }),
  z.strictObject({
    type: z.literal('text'),
    text: z.string().trim().min(1).max(300),
    when: condition.optional(),
  }),
  z.strictObject({
    type: z.literal('metric'),
    label: name,
    op: z.enum(['count', 'sum', 'average']),
    field: key.optional(),
    when: condition.optional(),
  }),
])
const formula = z.strictObject({
  ...field,
  left: key,
  right: key,
  op: z.enum(['add', 'subtract', 'multiply', 'divide']),
})
const shortcut = z.strictObject({
  id: key.refine(
    (id) => !['add', 'update', 'remove', 'delete', 'drop', 'run'].includes(id),
    'Reserved action',
  ),
  label: name,
  field: key,
  value: z.union([name, z.boolean()]),
  when: condition.optional(),
})
const view = z.strictObject({
  layout: z.enum(['list', 'cards', 'table']),
  title: key,
  details: z.array(key).max(7).optional(),
  search: z.boolean().optional(),
  filterBy: key.optional(),
  groupBy: key.optional(),
  sort: z.strictObject({ field: key, direction: z.enum(['asc', 'desc']) }).optional(),
  actions: z.array(shortcut).max(4).optional(),
  blocks: z.array(block).min(2).max(10).optional(),
  computed: z.array(formula).max(4).optional(),
  visibility: z
    .array(z.strictObject({ field: key, when: condition }))
    .max(12)
    .optional(),
})
export type RecordView = z.infer<typeof view>
export type Shortcut = z.infer<typeof shortcut>
type Fields = z.infer<typeof fields>
function validateView({ fields, view }: { fields: Fields; view?: RecordView }, ctx: z.RefinementCtx) {
  if (!view) return
  const lookup = new Map(fields.map((f) => [f.key, f]))
  const error = (path: (string | number)[], message: string) =>
    ctx.addIssue({ code: 'custom', path: ['view', ...path], message })
  const check = (condition: Condition | undefined, path: (string | number)[]) => {
    if (!condition) return
    const field = lookup.get(condition.field)
    if (!field || !fieldSchema(field).safeParse(condition.equals).success)
      error([...path, 'when'], 'Expected an existing field and matching value')
  }
  const numeric = (k: string) => lookup.get(k)?.type === 'number'
  const extras = new Set<string>()
  for (const [i, c] of (view.computed ?? []).entries()) {
    if (!numeric(c.left) || !numeric(c.right) || lookup.has(c.key) || extras.has(c.key))
      error(['computed', i], 'Use two numeric source fields and a new field key')
    extras.add(c.key)
  }
  if (view.blocks) {
    for (const type of ['form', 'collection'])
      if (view.blocks.filter((b) => b.type === type).length !== 1)
        error(['blocks'], 'Include exactly one form and one collection')
    view.blocks.forEach((b, i) => {
      if (
        b.type === 'metric' &&
        (b.op === 'count' ? !!b.field : !b.field || (!numeric(b.field) && !extras.has(b.field)))
      )
        error(['blocks', i], 'Metrics need a numeric field except count')
      if ('when' in b) check(b.when, ['blocks', i])
    })
  }
  view.visibility?.forEach((v, i) => {
    if ((!lookup.has(v.field) && !extras.has(v.field)) || v.field === view.title)
      error(['visibility', i], 'Only detail fields can be hidden')
    check(v.when, ['visibility', i])
  })
  if (!lookup.has(view.title)) error(['title'], 'Unknown title field')
  const seen = new Set([view.title])
  view.details?.forEach((k, i) => {
    if ((!lookup.has(k) && !extras.has(k)) || seen.has(k))
      error(['details', i], 'Unknown or repeated detail field')
    seen.add(k)
  })
  if (view.sort && !lookup.has(view.sort.field) && !extras.has(view.sort.field))
    error(['sort', 'field'], 'Unknown sort field')
  for (const k of ['filterBy', 'groupBy'] as const) {
    const value = view[k]
    if (value === undefined) continue
    const field = lookup.get(value)
    if (field?.type !== 'flag' && field?.type !== 'choice') error([k], 'Use a choice or flag field')
  }
  const ids = new Set<string>(),
    labels = new Set<string>()
  view.actions?.forEach((action, i) => {
    check(action.when, ['actions', i])
    const f = lookup.get(action.field)
    if (ids.has(action.id) || labels.has(action.label)) error(['actions', i], 'Duplicate action id or label')
    ids.add(action.id)
    labels.add(action.label)
    if (
      !(f?.type === 'choice' && typeof action.value === 'string' && f.options.includes(action.value)) &&
      !(f?.type === 'flag' && typeof action.value === 'boolean')
    )
      error(['actions', i], 'Action must set an allowed choice or flag')
  })
}
const shape = { fields, agentEdit: z.boolean(), view: view.optional() }
export const kinds = [
  z.strictObject({ ...actionFields, kind: z.literal('records'), ...shape }).superRefine(validateView),
] as const
export type Records = z.infer<(typeof kinds)[0]>
const extraPage = z
  .strictObject({ ...actionFields, id: key, fields, view: view.optional() })
  .superRefine(validateView)
const migration = z.strictObject({
  from: z.int().positive(),
  steps: z
    .array(
      z.discriminatedUnion('type', [
        z.strictObject({
          type: z.literal('add'),
          action: appKey,
          field: key,
          value: z.union([z.string().max(240), z.number(), z.boolean()]),
        }),
        z.strictObject({ type: z.literal('rename'), action: appKey, field: key, to: key }),
      ]),
    )
    .min(1)
    .max(32),
})
export const pluginPackage = z
  .strictObject({
    sdk: z.literal(1),
    id: appKey,
    name,
    version: z.int().positive(),
    ...shape,
    pages: z.array(extraPage).max(7).optional(),
    migration: migration.optional(),
  })
  .superRefine(validateView)
  .superRefine((pkg, ctx) => {
    const pages = definitions(pkg)
    const issue = (message: string) => ctx.addIssue({ code: 'custom', path: ['pages'], message })
    if (new Set(pages.map((p) => p.id)).size !== pages.length)
      issue('Duplicate page action or reserved entries id')
    for (const page of pages)
      for (const f of page.fields) {
        if (f.type !== 'reference') continue
        const dest = pages.find((p) => p.id === f.target)?.fields.find((field) => field.key === f.display)
        if (!dest || dest.type === 'reference' || page.id === f.target)
          issue('Reference needs a different page and a scalar display field')
      }
    const visited = new Set<string>()
    function acyclic(id: string, path: string[]): boolean {
      if (path.includes(id)) return false
      if (visited.has(id)) return true
      visited.add(id)
      return (
        pages
          .find((p) => p.id === id)
          ?.fields.every((f) => f.type !== 'reference' || acyclic(f.target, [...path, id])) ?? true
      )
    }
    if (!pages.every((p) => acyclic(p.id, []))) issue('Required references must not form cycles')
    if (pkg.migration) {
      if (pkg.migration.from >= pkg.version) issue('Migration must start at an earlier version')
      const touched = new Set<string>()
      for (const step of pkg.migration.steps) {
        const def = pages.find((p) => p.id === step.action)
        const target = step.type === 'rename' ? step.to : step.field
        const f = def?.fields.find((f) => f.key === target)
        if (
          !f ||
          touched.has(step.action + ':' + target) ||
          (step.type === 'add' &&
            (f.type === 'reference' || !fieldSchema(f).safeParse(step.value).success)) ||
          (step.type === 'rename' && def?.fields.some((f) => f.key === step.field))
        )
          issue('Invalid migration step')
        touched.add(step.action + ':' + target)
      }
    }
  })
export type PluginPackage = z.infer<typeof pluginPackage>
export function definition(pkg: PluginPackage): Records {
  return {
    id: 'entries',
    name: pkg.name,
    kind: 'records',
    fields: pkg.fields,
    agentEdit: pkg.agentEdit,
    ...(pkg.view ? { view: pkg.view } : {}),
  }
}
export function definitions(pkg: PluginPackage): Records[] {
  return [
    definition(pkg),
    ...(pkg.pages ?? []).map((page) => ({ ...page, kind: 'records' as const, agentEdit: pkg.agentEdit })),
  ]
}
export function fieldSchema(f: Fields[number]): z.ZodType<string | number | boolean> {
  return f.type === 'text'
    ? z.string().trim().min(1).max(240)
    : f.type === 'flag'
      ? z.boolean()
      : f.type === 'number'
        ? z.number().min(-1e12).max(1e12)
        : f.type === 'reference'
          ? z.string().uuid()
          : z.enum(f.options)
}
export function valueSchema({ fields }: Records) {
  const shape: Record<string, z.ZodType<string | number | boolean>> = {}
  for (const f of fields) shape[f.key] = fieldSchema(f)
  return z.strictObject(shape)
}
