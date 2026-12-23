import type { z } from 'zod'
import type { AppView } from '../shared/model.ts'
import { InputError } from './input-error.ts'
type Items = AppView['items']
type Action = AppView['definition']
// Only trusted server facets declare operations. The host owns identity, revision and persistence.
export function operation<T>(
  schema: z.ZodType<T>,
  apply: (items: Items, input: T, definition: Action) => Items,
) {
  return (items: Items, input: unknown, definition: Action) => {
    const parsed = schema.safeParse(input)
    if (!parsed.success) throw new InputError('작업 입력을 확인하세요.')
    return apply(items, parsed.data, definition)
  }
}
