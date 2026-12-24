import { insertReference } from './references.ts'
import { useState } from 'react'
import { askConfirm } from '../../web/confirm.ts'

export function TurnReview({ id, panel, thread }: { id: string; panel?: boolean; thread?: string }) {
  const [files, list] = useState<string[]>()
  const [active, select] = useState('')
  const [diff, show] = useState('')
  const [note, say] = useState('')
  const [busy, wait] = useState(false)
  const url = '/api/review/' + id
  async function load(name?: string, undo = false) {
    if (busy) return
    if (
      undo &&
      !(await askConfirm(
        name + ' 파일을 실행 전 내용으로 되돌릴까요? 실행 중 직접 편집한 내용도 되돌립니다.',
      ))
    )
      return
    wait(true)
    say('')
    try {
      const response = await fetch(
        url + (name && !undo ? '?' + new URLSearchParams({ path: name }) : ''),
        undo
          ? {
              method: 'POST',
              headers: { 'X-Orbit-Client': '1', 'X-Orbit-Confirm': id, 'Content-Type': 'application/json' },
              body: JSON.stringify({ path: name }),
            }
          : { headers: { 'X-Orbit-Client': '1' } },
      )
      if (!response.ok) throw Error()
      const data = await response.json()
      if (undo) {
        list(files?.filter((p) => p !== name))
        say('실행 전 내용으로 되돌렸습니다.')
      } else if (!name) list(data.files)
      select(undo ? '' : (name ?? ''))
      show(data.patch ?? '')
    } catch {
      say(
        undo
          ? '되돌리지 못했습니다. 실행 후 변경 사항과 진행 중인 작업을 확인하세요.'
          : '비교 기록을 열 수 없습니다.',
      )
    } finally {
      wait(false)
    }
  }
  return (
    <details
      className="turn-review orbit-disclosure"
      open={panel || undefined}
      onToggle={(e) => {
        if (e.currentTarget.open && !files) void load()
      }}
    >
      <summary>실행 전후 변경 비교</summary>
      <p className="hint">
        일부 Git 추적 파일만 비교합니다. 같은 시간에 다른 곳에서 편집한 내용도 포함됩니다.
      </p>
      {files?.length === 0 && <p>비교할 변경이 없습니다.</p>}
      {files?.map((name) => (
        <div key={name}>
          <button
            disabled={busy}
            className="plain"
            aria-expanded={active === name}
            onClick={() => (active === name ? select('') : void load(name))}
          >
            {name}
          </button>
          {active === name && (
            <>
              <pre className="patch copy">
                {diff.split('\n').map((line, i) => (
                  <span
                    key={i}
                    data-change={line.startsWith('+') ? 'add' : line.startsWith('-') ? 'remove' : undefined}
                  >
                    {line}
                    {'\n'}
                  </span>
                ))}
              </pre>
              {thread && (
                <button
                  className="plain"
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(event) => {
                    const selection = document.getSelection()
                    const pre = event.currentTarget.previousElementSibling
                    const quote =
                      selection && pre?.contains(selection.anchorNode) && pre.contains(selection.focusNode)
                        ? selection.toString()
                        : ''
                    insertReference(
                      thread,
                      name +
                        (quote
                          ? '\n' +
                            quote
                              .split('\n')
                              .map((line) => '> ' + line)
                              .join('\n')
                          : '') +
                        '\n',
                    )
                  }}
                >
                  경로와 선택한 변경 인용
                </button>
              )}
              <button disabled={busy} onClick={() => void load(name, true)}>
                이 파일 되돌리기
              </button>
            </>
          )}
        </div>
      ))}
      {note && <p role="status">{note}</p>}
    </details>
  )
}
