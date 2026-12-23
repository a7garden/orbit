import { z } from 'zod'
import { randomUUID } from 'node:crypto'
import { operation } from '../../server/operation.ts'
import { projectApp, type AppView } from '../../shared/model.ts'
import { InputError } from '../../server/input-error.ts'
import type { ServerFacet } from '../../server/thing-host.ts'
const fields = { title: z.string().trim().min(1).max(240), column: z.int().min(0).max(5) }
function put(
  items: AppView['items'],
  definition: AppView['definition'],
  item: string,
  title: string,
  column: number,
) {
  if (definition.kind !== 'board' || column >= definition.columns.length)
    throw new InputError('보드 열을 확인하세요.')
  const at = items.findIndex((i) => i.id === item)
  if (at < 0 && items.length >= 500) throw new InputError('한 보드에는 최대 500개까지 등록할 수 있습니다.')
  items[at < 0 ? items.length : at] = { id: item, title, column }
  return items
}
export default {
  app: {
    boards: projectApp.parse({
      version: 1,
      id: 'boards',
      name: '작업 보드',
      actions: [{ id: 'tasks', kind: 'board', name: '작업 보드', columns: ['할 일', '진행 중', '완료'] }],
    }),
  },
  kind: {
    board: {
      live: false,
      listError: '작업 페이지를 만들어 열어 주세요.',
      read: ({ items }) => items,
      operations: {
        add: operation(
          z.strictObject(fields),
          (items, input, definition) => put(items, definition, randomUUID(), input.title, input.column),
          {
            access: 'edit',
            description: 'Add one item. column is a zero-based index into definition.columns.',
          },
        ),
        update: operation(
          z.strictObject({ ...fields, item: z.string().uuid() }),
          (items, input, definition) => {
            if (!items.some((i) => i.id === input.item)) throw new InputError('보드 항목을 찾을 수 없습니다.')
            return put(items, definition, input.item, input.title, input.column)
          },
          {
            access: 'edit',
            description: 'Update an existing item by UUID, setting title and zero-based column.',
          },
        ),
      },
      change(items, definition, c) {
        if (definition.kind !== 'board') throw new InputError('보드가 아닙니다.')
        const at = items.findIndex((item) => item.id === c.item)
        if (c.type === 'page.drop') {
          if (at < 0) throw new InputError('항목을 찾을 수 없습니다.')
          items.splice(at, 1)
        } else put(items, definition, c.item, c.title, c.column)
      },
    },
  },
} satisfies ServerFacet
