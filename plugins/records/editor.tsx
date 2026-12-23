import { useState } from 'react'
import type { ThingItems } from '../../shared/thing.ts'
import { valueSchema, type Records } from './contract.ts'

export type Values = Record<string, string | number | boolean>
export function Editor({
  definition,
  items,
  busy,
  save,
}: {
  definition: Records
  items: ThingItems
  busy: boolean
  save: (values: Values, id?: string) => Promise<boolean>
}) {
  const [editing, edit] = useState<string>()
  const [error, fail] = useState(false)
  const row = items.find((r) => r.id === editing)
  return (
    <div className="record-editor">
      <form
        key={editing ?? 'new'}
        onSubmit={async (event) => {
          event.preventDefault()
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
              {f.type === 'choice' ? (
                <select name={'field-' + f.key} defaultValue={String(value ?? f.options[0])}>
                  {f.options.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              ) : f.type === 'flag' ? (
                <input type="checkbox" name={'field-' + f.key} defaultChecked={value === true} />
              ) : (
                <input
                  required
                  type={f.type === 'number' ? 'number' : 'text'}
                  step={f.type === 'number' ? 'any' : undefined}
                  name={'field-' + f.key}
                  defaultValue={String(value ?? '')}
                  maxLength={240}
                />
              )}
            </label>
          )
        })}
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
          <button className="primary" disabled={busy || (!editing && items.length >= 500)}>
            {editing ? '변경 저장' : '항목 추가'}
          </button>
        </div>
      </form>
      <h2>
        항목 <small>{items.length}</small>
      </h2>
      {items.map((r) => (
        <button
          type="button"
          className="link-row"
          disabled={busy}
          key={String(r.id)}
          onClick={() => {
            edit(String(r.id))
            fail(false)
          }}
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
    </div>
  )
}
