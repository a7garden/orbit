import { z } from 'zod'
import { appKey, name, actionFields } from '../../shared/thing.ts'

const key = appKey.refine((k) => k !== 'id' && !Object.hasOwn(Object.prototype, k), 'Reserved field')
const field = { key, label: name }
const fields = z
  .array(
    z.discriminatedUnion('type', [
      z.strictObject({ ...field, type: z.literal('text') }),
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
const shortcut = z.strictObject({
  id: key.refine(
    (id) => !['add', 'update', 'remove', 'delete', 'drop', 'run'].includes(id),
    'Reserved action',
  ),
  label: name,
  field: key,
  value: z.union([name, z.boolean()]),
})
const view = z.strictObject({
  layout: z.enum(['list', 'cards']),
  title: key,
  details: z.array(key).max(7).optional(),
  search: z.boolean().optional(),
  filterBy: key.optional(),
  groupBy: key.optional(),
  sort: z.strictObject({ field: key, direction: z.enum(['asc', 'desc']) }).optional(),
  actions: z.array(shortcut).max(4).optional(),
})
export type RecordView = z.infer<typeof view>
export type Shortcut = z.infer<typeof shortcut>
type Fields = z.infer<typeof fields>
function validateView({ fields, view }: { fields: Fields; view?: RecordView }, ctx: z.RefinementCtx) {
  if (!view) return
  const lookup = new Map(fields.map((f) => [f.key, f]))
  const error = (path: (string | number)[], message: string) =>
    ctx.addIssue({ code: 'custom', path: ['view', ...path], message })
  if (!lookup.has(view.title)) error(['title'], 'Unknown title field')
  const seen = new Set([view.title])
  view.details?.forEach((k, i) => {
    if (!lookup.has(k) || seen.has(k)) error(['details', i], 'Unknown or repeated detail field')
    seen.add(k)
  })
  if (view.sort && !lookup.has(view.sort.field)) error(['sort', 'field'], 'Unknown sort field')
  for (const k of ['filterBy', 'groupBy'] as const) {
    const value = view[k]
    if (value === undefined) continue
    const field = lookup.get(value)
    if (field?.type !== 'flag' && field?.type !== 'choice') error([k], 'Use a choice or flag field')
  }
  const ids = new Set<string>(),
    labels = new Set<string>()
  view.actions?.forEach((action, i) => {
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
export const pluginPackage = z
  .strictObject({
    sdk: z.literal(1),
    id: appKey,
    name,
    version: z.int().positive(),
    ...shape,
  })
  .superRefine(validateView)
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
export function valueSchema({ fields }: Records) {
  const shape: Record<string, z.ZodType<string | number | boolean>> = {}
  for (const f of fields)
    shape[f.key] =
      f.type === 'text'
        ? z.string().trim().min(1).max(240)
        : f.type === 'flag'
          ? z.boolean()
          : f.type === 'number'
            ? z.number().min(-1e12).max(1e12)
            : z.enum(f.options)
  return z.strictObject(shape)
}
