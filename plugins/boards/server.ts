import { projectApp } from '../../shared/model.ts'
import { InputError } from '../../server/input-error.ts'
import type { ServerFacet } from '../../server/thing-host.ts'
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
      change(items, definition, c) {
        if (definition.kind !== 'board') throw new InputError('보드가 아닙니다.')
        const at = items.findIndex((item) => item.id === c.item)
        if (c.type === 'page.drop') {
          if (at < 0) throw new InputError('항목을 찾을 수 없습니다.')
          items.splice(at, 1)
        } else {
          if (c.column >= definition.columns.length) throw new InputError('보드 열을 확인하세요.')
          if (at < 0 && items.length >= 500)
            throw new InputError('한 보드에는 최대 500개까지 등록할 수 있습니다.')
          items[at < 0 ? items.length : at] = { id: c.item, title: c.title, column: c.column }
        }
      },
    },
  },
} satisfies ServerFacet
