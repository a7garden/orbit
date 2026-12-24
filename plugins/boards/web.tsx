import { Dropdown } from '../../web/dropdown.tsx'
import type { WebFacet } from '../../web/host.ts'
import { useState } from 'react'
import { Trash2, Plus } from 'lucide-react'
import { Icon, useOrbit } from '../../web/ui.tsx'
import type { PageContent, BoardItem } from '../../shared/model.ts'
function Board({ page }: { page: PageContent }) {
  const { busy, execute } = useOrbit()
  const [draft, set] = useState<Record<number, string>>({})
  if (page.definition.kind !== 'board') return null
  const { columns } = page.definition
  const ref = { id: page.id, revision: page.revision }
  return (
    <div className="work-board">
      {columns.map((col, i) => {
        const items = (page.items as BoardItem[]).filter((item) => item.column === i)
        const title = draft[i] ?? ''
        return (
          <section key={i}>
            <h2>
              {col} <small>{items.length}</small>
            </h2>
            {items.map((item) => (
              <div key={item.id} className="board-item">
                <div>{item.title}</div>
                <div className="actions">
                  <Dropdown
                    aria-label={item.title + ' 상태'}
                    disabled={busy}
                    value={i}
                    onChange={(e) =>
                      void execute({
                        type: 'page.item',
                        ...ref,
                        item: item.id,
                        title: item.title,
                        column: Number(e.target.value),
                      })
                    }
                  >
                    {columns.map((v, j) => (
                      <option key={j} value={j}>
                        {v}
                      </option>
                    ))}
                  </Dropdown>
                  <Icon
                    label={item.title + ' 삭제'}
                    onClick={() => void execute({ type: 'page.drop', ...ref, item: item.id })}
                  >
                    <Trash2 />
                  </Icon>
                </div>
              </div>
            ))}
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                if (!title.trim()) return
                if (await execute({ type: 'page.item', ...ref, column: i, item: crypto.randomUUID(), title }))
                  set((old) => (old[i] === title ? { ...old, [i]: '' } : old))
              }}
            >
              <input
                aria-label={col + '에 항목 추가'}
                maxLength={240}
                value={title}
                placeholder="항목 추가"
                onChange={(e) => set({ ...draft, [i]: e.target.value })}
              />
              <button aria-label={col + '에 저장'} disabled={busy || !title.trim()}>
                <Plus />
              </button>
            </form>
          </section>
        )
      })}
    </div>
  )
}

export default { kind: { board: Board } } satisfies WebFacet
