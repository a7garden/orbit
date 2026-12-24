import type { WebFacet } from '../../web/host.ts'
import { RailRow, type SectionProps, type Row } from '../../web/rail.tsx'
import { Pane } from '../../web/pane.tsx'
import { useOrbit, Icon } from '../../web/ui.tsx'
import { useState, useRef, useEffect } from 'react'
import { ChevronRight, Plus, SlidersHorizontal } from 'lucide-react'
import { roomMembers } from '../../shared/rooms.ts'
import type { Thread } from '../../shared/model.ts'
import { useDevice } from '../../web/preferences.ts'
import { Chat } from './chat.tsx'
const filters = ['전체', '실행 중', '대기 중', '단체방', '세션']
function ThreadPane({ title, all, now, focus }: SectionProps) {
  const { state, edit, current, page } = useOrbit()
  const projectsVisible = !useDevice().hidden['section:projects']
  const [filter, choose] = useState('전체')
  const [query, set] = useState('')
  const [options, show] = useState(false)
  const [completed, expand] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (focus) {
      show(true)
      choose('전체')
      set('')
    }
  }, [focus])
  useEffect(() => {
    if (options) {
      const frame = requestAnimationFrame(() => input.current?.focus())
      return () => cancelAnimationFrame(frame)
    }
  }, [focus, options])
  const q = query.trim().toLowerCase()
  function matches(t: Thread) {
    return (
      !q ||
      [t.name, t.project, ...roomMembers(t, state.threads).map((b) => b.name)]
        .join(' ')
        .toLowerCase()
        .includes(q)
    )
  }
  const visible = all
    .filter(({ t, last, bucket }) => {
      // Project conversations already appear below their project; keep global search and filters complete.
      if (
        projectsVisible &&
        t.kind === 'project' &&
        t.project &&
        filter === '전체' &&
        !options &&
        !q &&
        !bucket
      )
        return false
      if (!last && t.kind === 'staff' && !q && !bucket && !(page === 'thread' && current === t.id))
        return false
      return (
        (filter === '전체' ||
          bucket === filter ||
          (filter === '세션' && t.kind === 'project') ||
          (filter === '단체방' && t.kind === 'room')) &&
        matches(t)
      )
    })
    .sort(
      (a, b) =>
        Number(b.status === '실행 중') - Number(a.status === '실행 중') ||
        Number(b.status === '승인 대기') - Number(a.status === '승인 대기') ||
        (b.last?.created ?? 0) - (a.last?.created ?? 0),
    )
  const done = visible.filter(
    (r) => r.done && filter === '전체' && !q && !(page === 'thread' && current === r.t.id),
  )
  const finished = new Set(done)
  const render = (row: Row) => <RailRow key={row.t.id} row={row} now={now} />
  const activeRows = visible.filter((row) => !finished.has(row))
  return (
    <Pane
      title={title}
      count={activeRows.length}
      attention={activeRows.filter((r) => r.status === '승인 대기').length}
      working={activeRows.filter((r) => r.status === '실행 중').length}
      focus={focus + Number(options)}
      buttons={
        <>
          <Icon
            label="스레드 검색 및 필터"
            aria-pressed={options}
            onClick={() => {
              show(!options)
              set('')
              choose('전체')
            }}
          >
            <SlidersHorizontal />
          </Icon>
          <Icon label="새 세션" onClick={() => edit({ kind: 'session' })}>
            <Plus />
          </Icon>
        </>
      }
    >
      {options && (
        <div className="rail-filters">
          <input
            ref={input}
            type="search"
            aria-label="스레드 검색"
            placeholder="대화, 프로젝트, 참여 봇"
            value={query}
            onChange={(e) => set(e.target.value)}
          />
          <select aria-label="스레드 필터" value={filter} onChange={(e) => choose(e.target.value)}>
            {filters.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </div>
      )}
      {visible.filter((row) => !finished.has(row)).map(render)}
      {!visible.length && (
        <p className="rail-empty">
          {q || filter !== '전체' ? '일치하는 스레드가 없습니다.' : '새 세션을 열거나 봇에게 요청해 보세요.'}
        </p>
      )}
      {!!done.length && (
        <>
          <button className="plain rail-done" aria-expanded={completed} onClick={() => expand(!completed)}>
            완료 {done.length}
            <ChevronRight />
          </button>
          {completed && done.map(render)}
        </>
      )}
    </Pane>
  )
}

export default {
  sidebar: { threads: ThreadPane },
  page: {
    thread: {
      render: (state, id) => {
        const thread = state.threads.find((t) => t.id === id)
        return thread && <Chat thread={thread} key={thread.id} />
      },
    },
  },
} satisfies WebFacet
