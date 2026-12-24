import { Disclosure, Notice, Progress, Status } from '../../web/kit.tsx'
import { Dropdown } from '../../web/dropdown.tsx'
import { valuesFor, displayFields, linkRows, matches, metric, type Links } from './values.ts'
import { useEffect, useRef, useState } from 'react'
import { Collection, type Quick } from './collection.tsx'
import type { ThingItems } from '../../shared/thing.ts'
import { valueSchema, type Records } from './contract.ts'

export type Values = Record<string, string | number | boolean>
export function Editor({
  definition,
  items,
  busy,
  save,
  quick,
  revision,
  links = {},
}: {
  quick: Quick
  revision?: string
  links?: Links
  definition: Records
  items: ThingItems
  busy: boolean
  save: (values: Values, id?: string) => Promise<boolean>
}) {
  const [draft, edit] = useState<{ id: string; revision?: string }>()
  const editing = draft?.id
  const conflict = !!draft && draft.revision !== revision
  const [error, fail] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  function startEdit(id: string) {
    edit({ id, revision })
    fail(false)
  }
  useEffect(() => {
    if (!draft) return
    formRef.current?.scrollIntoView({ block: 'nearest' })
    formRef.current?.querySelector<HTMLElement>('input,button:not(:disabled)')?.focus({ preventScroll: true })
  }, [draft])
  const row = items.find((r) => r.id === editing)

  const computed = valuesFor(definition, items)
  const shown = linkRows(definition, computed, links)
  const form = (
    <form
      ref={formRef}
      key={draft ? draft.id + ':' + draft.revision : 'new'}
      onSubmit={async (event) => {
        event.preventDefault()
        if (conflict || busy) return
        const form = event.currentTarget
        const fields = new FormData(form)
        const input: Values = {}
        for (const f of definition.fields) {
          const value = String(fields.get('field-' + f.key) ?? '')
          input[f.key] =
            f.type === 'flag' ? fields.has('field-' + f.key) : f.type === 'number' ? Number(value) : value
        }
        const result = valueSchema(definition).safeParse(input)
        fail(!result.success)
        if (result.success && (await save(result.data, editing))) {
          form.reset()
          edit(undefined)
        }
      }}
    >
      {definition.fields.map((f) => {
        const value = row?.[f.key]
        return (
          <label key={f.key}>
            {f.label}
            {f.type === 'reference' ? (
              <Dropdown required name={'field-' + f.key} defaultValue={String(value ?? '')}>
                <option value="">
                  {links[f.key]?.length ? '연결할 항목 선택' : '대상 페이지에 항목을 먼저 추가하세요'}
                </option>
                {links[f.key]?.map((option) => (
                  <option value={option.id} key={option.id}>
                    {option.label}
                  </option>
                ))}
              </Dropdown>
            ) : f.type === 'choice' ? (
              <Dropdown name={'field-' + f.key} defaultValue={String(value ?? f.options[0])}>
                {f.options.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </Dropdown>
            ) : f.type === 'flag' ? (
              <input type="checkbox" name={'field-' + f.key} defaultChecked={value === true} />
            ) : (
              <input
                required
                type={f.type === 'number' ? 'number' : 'text'}
                min={f.type === 'number' ? -1e12 : undefined}
                max={f.type === 'number' ? 1e12 : undefined}
                step={f.type === 'number' ? 'any' : undefined}
                name={'field-' + f.key}
                defaultValue={String(value ?? '')}
                maxLength={240}
              />
            )}
          </label>
        )
      })}
      {!editing && items.length >= 500 && <p role="status">한 페이지에 항목 500개까지 추가할 수 있습니다.</p>}
      {conflict && <p role="alert">페이지가 변경됐습니다. 입력을 확인한 뒤 항목을 다시 선택하세요.</p>}
      {error && <p role="alert">공백이나 숫자 범위를 확인하세요.</p>}
      <div className="actions">
        {editing && (
          <button
            type="button"
            onClick={() => {
              edit(undefined)
              fail(false)
            }}
          >
            취소
          </button>
        )}
        <button className="primary" disabled={busy || conflict || (!editing && items.length >= 500)}>
          {editing ? '변경 저장' : '항목 추가'}
        </button>
      </div>
    </form>
  )
  const list = definition.view ? (
    <Collection
      fields={displayFields(definition)}
      view={definition.view}
      items={shown}
      busy={busy}
      edit={startEdit}
      editing={editing}
      quick={quick}
    />
  ) : (
    <>
      <h2>
        항목 <small>{items.length}</small>
      </h2>
      {shown.map((r) => (
        <button
          type="button"
          className="link-row"
          disabled={busy}
          key={String(r.id)}
          onClick={() => startEdit(String(r.id))}
        >
          <span>
            {definition.fields.map((f) => {
              const value = r[f.key]
              return (
                <span key={f.key}>
                  <small>{f.label}</small>{' '}
                  {typeof value === 'boolean' ? (value ? '예' : '아니요') : String(value)}{' '}
                </span>
              )
            })}
          </span>
          <small>수정</small>
        </button>
      ))}
    </>
  )
  const blocks = definition.view?.blocks
  return (
    <div className="record-editor">
      {blocks ? (
        blocks.map((b, i) => {
          switch (b.type) {
            case 'form':
              return <div key="form">{form}</div>
            case 'collection':
              return <div key="collection">{list}</div>
            case 'progress':
              return (
                <Progress
                  key={i}
                  label={b.label}
                  value={items.filter((r) => matches(r, b.when)).length}
                  total={items.length}
                />
              )
            case 'notice':
            case 'status':
            case 'disclosure':
              if (b.when && !items.some((r) => matches(r, b.when))) return null
              if (b.type === 'disclosure')
                return (
                  <Disclosure key={i} label={b.label}>
                    {b.text}
                  </Disclosure>
                )
              return b.type === 'notice' ? (
                <Notice key={i} tone={b.tone}>
                  {b.text}
                </Notice>
              ) : (
                <Status key={i} tone={b.tone} live>
                  {b.text}
                </Status>
              )
            case 'text':
              return !b.when || items.some((r) => matches(r, b.when)) ? (
                <p className="record-note" key={i}>
                  {b.text}
                </p>
              ) : null
            case 'metric': {
              const result = metric(
                computed.filter((r) => matches(r, b.when)),
                b.op,
                b.field,
              )
              return (
                <div key={i} className="record-metric">
                  <small>{b.label}</small>
                  <strong>
                    {result === null ? '—' : result.toLocaleString('ko-KR', { maximumFractionDigits: 4 })}
                  </strong>
                </div>
              )
            }
          }
        })
      ) : (
        <>
          {form}
          {list}
        </>
      )}
    </div>
  )
}
