import { z } from 'zod'
import type { AppView } from '../shared/model.ts'
import { InputError } from './input-error.ts'
type Items = AppView['items']
type Action = AppView['definition']
export type StorageContext = { db: import('node:sqlite').DatabaseSync; page: string }
export type Operation = {
  description: string
  access: 'host' | 'edit'
  input: object
  apply: (items: Items, input: unknown, definition: Action, storage?: StorageContext) => Items
}
// Only synchronous state reducers: no external side effects, identity or revision changes.
export function operation<T>(
  schema: z.ZodType<T>,
  apply: (items: Items, input: T, definition: Action, storage?: StorageContext) => Items,
  options: { description: string; access?: Operation['access'] } = { description: '' },
): Operation {
  return {
    description: options.description,
    access: options.access ?? 'host',
    input: z.toJSONSchema(schema, { io: 'input' }),
    apply(items, input, definition, storage) {
      const parsed = schema.safeParse(input)
      if (!parsed.success) throw new InputError('작업 입력을 확인하세요.')
      return apply(items, parsed.data, definition, storage)
    },
  }
}
