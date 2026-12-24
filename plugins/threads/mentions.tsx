import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { File, Folder } from 'lucide-react'
import type { FileListView } from '../../shared/model.ts'
import { useResource } from '../../web/resource.ts'
import { completeReference, fileToken } from './references.ts'

export function useFiles(
  project: string | null | undefined,
  draft: string,
  insert: (text: string, caret: number) => void,
) {
  const [cursor, point] = useState(-1)
  const [dismissed, dismiss] = useState('')
  const [index, highlight] = useState(0)
  const id = useId()
  const token = project && fileToken(draft, cursor)
  const visible = token && dismissed !== draft
  const response = useResource<FileListView>(
    project && token && visible
      ? 'folder?' + new URLSearchParams({ id: project, path: token.path })
      : undefined,
    0,
  )
  const choices =
    token && visible
      ? (response?.data?.entries ?? [])
          .filter((item) => !/[\\\x00-\x1f]/.test(item.name) && item.name.toLowerCase().includes(token.query))
          .sort(
            (a, b) =>
              Number(b.name.toLowerCase().startsWith(token.query)) -
              Number(a.name.toLowerCase().startsWith(token.query)),
          )
          .slice(0, 10)
      : []
  const active = Math.min(index, choices.length - 1)
  const list = useRef<HTMLDivElement>(null)
  function choose(i: number) {
    if (!token || !choices[i]) return
    const item = choices[i]
    const path = [token.path, item.name].filter(Boolean).join('/')
    const value = completeReference(draft, cursor, path, item.folder)
    if (!value) return
    insert(value.text, value.caret)
    point(value.caret)
    highlight(0)
  }
  function keydown(e: KeyboardEvent) {
    if (!visible || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return false
    if (e.key === 'Escape') dismiss(draft)
    else if (choices.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      const i = (active + (e.key === 'ArrowUp' ? -1 : 1) + choices.length) % choices.length
      highlight(i)
      list.current?.children[i]?.scrollIntoView({ block: 'nearest' })
    } else if (choices.length && (e.key === 'Tab' || e.key === 'Enter')) choose(active)
    else if (e.key === 'Enter') {
      // Never turn a failed or empty lookup into an unintended send.
      if (response) dismiss(draft)
    } else return false
    e.preventDefault()
    e.stopPropagation()
    return true
  }
  return {
    keydown,
    blur(target: EventTarget | null) {
      if (!(target instanceof Node && list.current?.contains(target))) point(-1)
    },
    move(field: HTMLTextAreaElement) {
      point(field.selectionStart === field.selectionEnd ? field.selectionStart : -1)
      dismiss('')
      highlight(0)
    },
    menu: visible && (
      <div className="file-mentions orbit-enter" ref={list} id={id} role="listbox" aria-label="프로젝트 경로">
        {choices.map((item, i) => (
          <button
            key={item.name}
            className="plain"
            role="option"
            tabIndex={-1}
            type="button"
            id={id + '-' + i}
            aria-selected={i === active}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose(i)}
          >
            {item.folder ? <Folder size={14} /> : <File size={14} />}
            <span className="truncate">{item.name}</span>
          </button>
        ))}
        {!choices.length && (
          <small role="status">
            {response?.failed
              ? '폴더를 읽을 수 없습니다.'
              : response
                ? response.data?.truncated
                  ? '표시한 500개 항목에 일치하는 경로가 없습니다.'
                  : '일치하는 경로가 없습니다.'
                : '불러오는 중…'}
          </small>
        )}
      </div>
    ),
    controls: visible ? id : undefined,
    active: active >= 0 ? id + '-' + active : undefined,
  }
}
