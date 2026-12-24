import { ArrowUp, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Dropdown } from '../../web/dropdown.tsx'
import { manifestFor, starters, type Column, type Design } from './designer.ts'
import { pluginPackage } from './contract.ts'

export function Designer({
  review,
  locked,
  clear,
}: {
  review: (source: string) => void
  locked: boolean
  clear: () => void
}) {
  const [drafts, set] = useState(starters)
  const [index, pick] = useState(0)
  const design = drafts[index]
  const { columns } = design
  function update(patch: Partial<Design>) {
    clear()
    set(drafts.map((d, i) => (i === index ? { ...d, ...patch } : d)))
  }
  function change(i: number, patch: Partial<Column>) {
    update({ columns: columns.map((c, j) => (i === j ? { ...c, ...patch } : c)) })
  }
  const groups = columns.filter((c) => c.type === 'choice' || c.type === 'flag')
  const numbers = columns.filter((c) => c.type === 'number')
  const parsed = pluginPackage.safeParse(manifestFor(design))
  const error = !/^[a-z][a-z0-9-]{0,47}$/.test(design.id)
    ? '앱 ID는 소문자로 시작하고 소문자, 숫자, 하이픈만 사용할 수 있습니다.'
    : !design.name.trim()
      ? '앱 이름을 입력하세요.'
      : (columns
          .map((c, i) => {
            if (!c.label.trim()) return `${i + 1}번째 필드 이름을 입력하세요.`
            if (c.type === 'choice') {
              const opts = (c.choices ?? '').split(',').map((s) => s.trim())
              if (
                opts.length < 2 ||
                opts.length > 12 ||
                opts.some((o) => !o || o.length > 72) ||
                new Set(opts).size !== opts.length
              )
                return `${c.label}에 서로 다른 선택지 2~12개를 쉼표로 구분해 입력하세요. (각 72자 이내)`
            }
          })
          .find(Boolean) ?? (!parsed.success ? '이름 길이와 필드 값을 확인하세요.' : ''))
  return (
    <fieldset className="sdk-design" disabled={locked}>
      <legend>새 앱 만들기</legend>
      <div className="sdk-switch" role="group" aria-label="시작 양식">
        {starters.map((s, i) => (
          <button
            type="button"
            key={s.id}
            aria-pressed={index === i}
            onClick={() => {
              pick(i)
              clear()
            }}
          >
            {s.name}
          </button>
        ))}
      </div>
      <div className="sdk-fields">
        <label>
          앱 이름
          <input value={design.name} maxLength={72} onChange={(e) => update({ name: e.target.value })} />
        </label>
        <label>
          앱 ID
          <input
            value={design.id}
            spellCheck={false}
            maxLength={48}
            onChange={(e) => update({ id: e.target.value })}
          />
        </label>
      </div>
      <div className="sdk-line">
        <strong>필드 {columns.length} / 8</strong>
        <small>첫 필드가 항목 제목입니다.</small>
      </div>
      {columns.map((c, i) => (
        <div className="sdk-column" key={c.key}>
          <input
            aria-label={`${i + 1}번째 필드 이름`}
            maxLength={72}
            value={c.label}
            onChange={(e) => change(i, { label: e.target.value })}
          />
          <Dropdown
            aria-label={`${i + 1}번째 필드 유형`}
            value={c.type}
            onChange={(e) => change(i, { type: e.target.value as Column['type'] })}
          >
            <option value="text">텍스트</option>
            <option value="number">숫자</option>
            <option value="flag">체크</option>
            <option value="choice">선택</option>
          </Dropdown>
          <button
            type="button"
            title="위로 이동"
            aria-label={`${i + 1}번째 필드 위로 이동`}
            disabled={!i}
            onClick={() => {
              const next = columns.slice()
              next.splice(i - 1, 0, ...next.splice(i, 1))
              update({ columns: next })
            }}
          >
            <ArrowUp size={14} />
          </button>
          <button
            type="button"
            title="삭제"
            aria-label={`${i + 1}번째 필드 삭제`}
            disabled={columns.length === 1}
            onClick={() => update({ columns: columns.filter((f) => f !== c) })}
          >
            <Trash2 size={14} />
          </button>
          {c.type === 'choice' && (
            <input
              className="sdk-options"
              aria-label={c.label + ' 선택지'}
              placeholder="선택지 1, 선택지 2"
              value={c.choices ?? ''}
              onChange={(e) => change(i, { choices: e.target.value })}
            />
          )}
        </div>
      ))}
      <button
        type="button"
        disabled={columns.length === 8}
        onClick={() => {
          let n = 1
          while (columns.some((c) => c.key === 'field-' + n)) n++
          update({ columns: [...columns, { key: 'field-' + n, label: '', type: 'text' }] })
        }}
      >
        <Plus size={14} />
        필드 추가
      </button>
      <div className="sdk-fields">
        <label>
          기본 보기
          <Dropdown
            value={design.layout}
            onChange={(e) => update({ layout: e.target.value as Design['layout'] })}
          >
            <option value="list">목록</option>
            <option value="cards">카드</option>
            <option value="table">표</option>
          </Dropdown>
        </label>
        {(
          [
            ['group', '그룹 기준', groups],
            ['total', '합계 표시', numbers],
          ] as const
        ).map(
          ([key, label, fields]) =>
            fields.length > 0 && (
              <label key={key}>
                {label}
                <Dropdown
                  value={fields.find((f) => f.key === design[key])?.key ?? ''}
                  onChange={(e) => update({ [key]: e.target.value })}
                >
                  <option value="">없음</option>
                  {fields.map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.label}
                    </option>
                  ))}
                </Dropdown>
              </label>
            ),
        )}
      </div>
      {error && <p role="status">{error}</p>}
      <button
        type="button"
        disabled={!parsed.success || !!error}
        onClick={() => parsed.success && review(JSON.stringify(parsed.data, null, 2))}
      >
        예시 데이터로 미리보기
      </button>
    </fieldset>
  )
}
