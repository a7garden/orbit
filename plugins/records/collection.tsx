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
  const { groups, count } = projectRows(fields, view, items, query, filter)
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
          <div className={'record-results ' + view.layout}>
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
                      .filter(
                        (f) =>
                          view.visibility?.every((rule) => rule.field !== f.key || matches(row, rule.when)) ??
                          true,
                      )
                      .map((f) => (
                        <span key={f.key}>
                          <small>{f.label}</small> {display(row[f.key])}
                        </span>
                      ))}
                    <small className="record-edit">{editing === id ? '수정 중' : '수정'}</small>
                  </button>
                  {view.actions?.length ? (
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
                  ) : null}
                </div>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
