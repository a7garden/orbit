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
const shape = { fields, agentEdit: z.boolean() }
export const kinds = [z.strictObject({ ...actionFields, kind: z.literal('records'), ...shape })] as const
export type Records = z.infer<(typeof kinds)[0]>
export const pluginPackage = z.strictObject({
  sdk: z.literal(1),
  id: appKey,
  name,
  version: z.int().positive(),
  ...shape,
})
export type PluginPackage = z.infer<typeof pluginPackage>
export function definition(pkg: PluginPackage): Records {
  return { id: 'entries', name: pkg.name, kind: 'records', fields: pkg.fields, agentEdit: pkg.agentEdit }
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
