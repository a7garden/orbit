import { List, LayoutGrid, Table2, ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { Dropdown } from '../../web/dropdown.tsx'
import { matches } from './values.ts'
import { useState } from 'react'
import type { ThingItems } from '../../shared/thing.ts'
import type { Records, RecordView, Shortcut } from './contract.ts'
import { display, options, projectRows } from './projection.ts'
export type Quick = (action: Shortcut, id: string) => Promise<void>

export function Collection({
  fields,
  view,
  items,
  busy,
  edit,
  quick,
  editing,
}: {
  fields: Records['fields']
  view: RecordView
  items: ThingItems
  busy: boolean
  edit: (id: string) => void
  quick: Quick
  editing?: string
}) {
  const [query, search] = useState('')
  const [filter, choose] = useState('')
  const lookup = new Map(fields.map((f) => [f.key, f]))
  const filterField = view.filterBy ? lookup.get(view.filterBy) : undefined
  const details = view.details?.map((k) => lookup.get(k)!) ?? fields.filter((f) => f.key !== view.title)
  const [layout, setLayout] = useState<RecordView['layout']>(view.layout)
  const [sort, setSort] = useState(view.sort)
  const { groups, count } = projectRows(fields, { ...view, sort }, items, query, filter)
  const columns = [lookup.get(view.title)!, ...details]
  const visible = (row: ThingItems[number], key: string) =>
    view.visibility?.every((rule) => rule.field !== key || matches(row, rule.when)) ?? true
  function shortcuts(row: ThingItems[number]) {
    const id = String(row.id),
      title = display(row[view.title])
    return view.actions?.length ? (
      <div className="record-shortcuts">
        {view.actions
          .filter((action) => matches(row, action.when))
          .map((action) => {
            const target = lookup.get(action.field)!
            const effect = target.label + ' → ' + display(action.value)
            return (
              <button
                type="button"
                key={action.id}
                disabled={busy || !!editing || row[action.field] === action.value}
                aria-label={title + ' · ' + action.label + ' (' + effect + ')'}
                title={effect}
                onClick={() => void quick(action, id)}
              >
                {action.label}
              </button>
            )
          })}
      </div>
    ) : null
  }
  return (
    <div className="record-collection">
      <div className="record-controls">
        <h2>
          항목 <small>{count === items.length ? count : count + ' / ' + items.length}</small>
        </h2>
        {view.search && (
          <input
            aria-label="항목 검색"
            type="search"
            placeholder="항목 검색"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        )}
        {filterField && (
          <Dropdown
            aria-label={filterField.label + ' 필터'}
            value={filter}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">{filterField.label} 전체</option>
            {options(filterField).map((v) => (
              <option value={String(v)} key={String(v)}>
                {display(v)}
              </option>
            ))}
          </Dropdown>
        )}
        <div className="sdk-switch" role="group" aria-label="보기 방식">
          {(
            [
              ['list', List, '목록'],
              ['cards', LayoutGrid, '카드'],
              ['table', Table2, '표'],
            ] as const
          ).map(([mode, Icon, name]) => (
            <button
              key={mode}
              type="button"
              title={name}
              aria-label={name + ' 보기'}
              aria-pressed={layout === mode}
              onClick={() => setLayout(mode)}
            >
              <Icon size={15} />
            </button>
          ))}
        </div>
        {(query || filter || sort !== view.sort) && (
          <button
            type="button"
            onClick={() => {
              search('')
              choose('')
              setSort(view.sort)
            }}
          >
            조건 초기화
          </button>
        )}
      </div>
      {!count && (
        <p className="hint">{items.length ? '조건에 맞는 항목이 없습니다.' : '아직 항목이 없습니다.'}</p>
      )}
      {groups.map((group) => (
        <div className="record-group" key={group.label}>
          {group.label && (
            <h3>
              {group.label} <small>{group.items.length}</small>
            </h3>
          )}
          {layout === 'table' ? (
            <div className="sdk-table" tabIndex={0} role="region" aria-label={group.label || '항목 표'}>
              <table>
                <thead>
                  <tr>
                    {columns.map((f) => {
                      const active = sort?.field === f.key
                      const Icon = !active ? ArrowUpDown : sort.direction === 'asc' ? ArrowUp : ArrowDown
                      return (
                        <th
                          key={f.key}
                          scope="col"
                          aria-sort={!active ? 'none' : sort.direction === 'asc' ? 'ascending' : 'descending'}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setSort({
                                field: f.key,
                                direction: active && sort.direction === 'asc' ? 'desc' : 'asc',
                              })
                            }
                          >
                            {f.label}
                            <Icon size={13} />
                          </button>
                        </th>
                      )
                    })}
                    {!!view.actions?.length && <th scope="col">빠른 작업</th>}
                  </tr>
                </thead>
                <tbody>
                  {group.items.map((row) => (
                    <tr key={String(row.id)} data-editing={editing === row.id}>
                      {columns.map((f) => (
                        <td key={f.key} data-type={f.type}>
                          {f.key === view.title ? (
                            <button
                              className="plain"
                              type="button"
                              disabled={busy}
                              onClick={() => edit(String(row.id))}
                            >
                              {display(row[f.key])}
                              {editing === row.id ? ' · 수정 중' : ''}
                            </button>
                          ) : visible(row, f.key) ? (
                            display(row[f.key])
                          ) : (
                            '—'
                          )}
                        </td>
                      ))}
                      {!!view.actions?.length && <td>{shortcuts(row)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className={'record-results ' + layout}>
              {group.items.map((row) => {
                const id = String(row.id),
                  title = display(row[view.title])
                return (
                  <div className="record-result" key={id}>
                    <button
                      type="button"
                      className="plain record-open"
                      disabled={busy}
                      onClick={() => edit(id)}
                    >
                      <strong>{title}</strong>
                      {details
                        .filter((f) => visible(row, f.key))
                        .map((f) => (
                          <span key={f.key}>
                            <small>{f.label}</small> {display(row[f.key])}
                          </span>
                        ))}
                      <small className="record-edit">{editing === id ? '수정 중' : '수정'}</small>
                    </button>
                    {shortcuts(row)}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
