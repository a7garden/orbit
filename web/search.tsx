import { Dropdown } from './dropdown.tsx'
import { useEffect, useState, useRef } from 'react'
import { Search } from 'lucide-react'
import type { Run } from '../shared/model.ts'
import type { MessageResults } from '../shared/preferences.ts'
import { Dialog, Time, useOrbit } from './ui.tsx'
import { focusRun } from './preferences.ts'
const labels: Record<string, string> = {
  done: '완료',
  running: '실행 중',
  failed: '실패',
  queued: '대기',
  approval: '승인 요청',
  cancelled: '취소',
  uncertain: '확인 필요',
  rejected: '반려',
  starting: '시작 중',
}
export function SearchMessages({ thread, initial }: { thread?: string; initial?: string }) {
  const { state, edit, go } = useOrbit()
  const [q, type] = useState(initial ?? '')
  const [owner, select] = useState(thread ?? '')
  const [project, scope] = useState('')
  const [phase, filter] = useState('')
  const [from, start] = useState('')
  const [until, end] = useState('')
  const [cursor, next] = useState(0)
  const [results, show] = useState<MessageResults>()
  const [status, say] = useState('')
  const params = new URLSearchParams({ q })
  if (owner) params.set('thread', owner)
  if (project) params.set('project', project)
  if (phase) params.set('phase', phase)
  if (from) params.set('from', String(+new Date(from + 'T00:00')))
  if (until) {
    const date = new Date(until + 'T00:00')
    date.setDate(date.getDate() + 1)
    params.set('until', String(+date))
  }
  const query = params.toString()
  useEffect(() => {
    const controller = new AbortController()
    if (!cursor) show(undefined)
    say('검색 중…')
    const timer = setTimeout(async () => {
      try {
        const response = await fetch('/api/messages?' + query + (cursor ? '&before=' + cursor : ''), {
          signal: controller.signal,
          headers: { 'X-Orbit-Client': '1' },
        })
        if (!response.ok) throw Error()
        const result: MessageResults = await response.json()
        if (controller.signal.aborted) return
        show((old) => (cursor && old ? { ...result, hits: [...old.hits, ...result.hits] } : result))
        say('')
      } catch {
        if (!controller.signal.aborted) say('검색하지 못했습니다. 연결과 검색 조건을 확인하세요.')
      }
    }, 160)
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [query, cursor])
  const matches = (s: string) => q.trim() && s.toLowerCase().includes(q.trim().toLowerCase())
  const targets =
    owner || phase || from || until
      ? []
      : [
          ...state.threads
            .filter((t) => !t.archived && (!project || t.project === project) && matches(t.name))
            .map((t) => ({ id: t.id, label: t.name, kind: 'thread' as const })),
          ...state.projects
            .filter((p) => !project && matches(p.id))
            .map((p) => ({ id: p.id, label: p.id, kind: 'project' as const })),
          ...(state.pages ?? [])
            .filter((p) => (!project || p.project === project) && matches(p.name))
            .map((p) => ({ id: p.id, label: p.name, kind: 'page' as const })),
        ]
  return (
    <Dialog title={owner ? '대화에서 찾기' : '전체 검색'}>
      <div className="message-search" onChange={() => next(0)}>
        <label className="query">
          <Search />
          <input
            type="search"
            data-first
            maxLength={180}
            value={q}
            onChange={(e) => type(e.target.value)}
            placeholder="메시지, 봇, 프로젝트, 작업 페이지 검색"
            aria-label="검색어"
          />
        </label>
        <div className="search-filters">
          <Dropdown
            aria-label="프로젝트 선택"
            value={project}
            onChange={(e) => {
              scope(e.target.value)
              select('')
            }}
          >
            <option value="">모든 프로젝트</option>
            {state.projects.map((p) => (
              <option key={p.id}>{p.id}</option>
            ))}
          </Dropdown>
          <Dropdown aria-label="대화 선택" value={owner} onChange={(e) => select(e.target.value)}>
            <option value="">모든 대화</option>
            {state.threads
              .filter((t) => !project || t.project === project)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {t.archived ? ' · 보관' : ''}
                </option>
              ))}
          </Dropdown>
          <Dropdown aria-label="작업 상태" value={phase} onChange={(e) => filter(e.target.value)}>
            <option value="">모든 상태</option>
            {Object.entries(labels).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </Dropdown>
          <label>
            시작일
            <input
              type="date"
              aria-label="시작일"
              value={from}
              max={until}
              onChange={(e) => start(e.target.value)}
            />
          </label>
          <label>
            종료일
            <input
              type="date"
              aria-label="종료일"
              value={until}
              min={from}
              onChange={(e) => end(e.target.value)}
            />
          </label>
        </div>
        {targets.slice(0, 10).map((t) => (
          <button className="plain result-row" key={t.kind + t.id} onClick={() => go(t.kind, t.id)}>
            {t.label} · {t.kind === 'project' ? '프로젝트' : t.kind === 'page' ? '작업 페이지' : '대화'}
          </button>
        ))}
        <small role="status">
          {status ||
            (!results?.hits.length
              ? '일치하는 메시지가 없습니다.'
              : '메시지 ' + results.hits.length + '개' + (results.more ? ' 이상' : ''))}
        </small>
        {results?.hits.map((r) => (
          <button
            key={r.id}
            className="plain result-row"
            onClick={() => {
              if (r.phase === 'approval') {
                edit({ kind: 'run', id: r.id })
                return
              }
              edit(null)
              focusRun(r.thread, r.id)
            }}
          >
            <b>{state.threads.find((t) => t.id === r.thread)?.name}</b> · {labels[r.phase]} ·{' '}
            <Time at={r.created} />
            <span>{r.snippet}</span>
          </button>
        ))}
        {results?.more && (
          <button disabled={!!status} onClick={() => next(results.hits.at(-1)!.cursor)}>
            이전 결과 더 보기
          </button>
        )}
      </div>
    </Dialog>
  )
}
export function Delegate({ run }: { run: Run }) {
  const { state, execute, busy, edit } = useOrbit()
  const source = state.threads.find((t) => t.id === run.thread)
  const targets = state.threads.filter(
    (t) =>
      t.kind === 'staff' && t.project === source?.project && !t.paused && !t.archived && t.id !== source?.id,
  )
  const request = useRef(crypto.randomUUID())
  return (
    <Dialog title="다른 봇에게 위임">
      {!targets.length ? (
        <p>같은 작업 위치에 위임할 수 있는 봇이 없습니다.</p>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            const data = new FormData(e.currentTarget)
            const id = await execute({
              type: 'run.delegate',
              id: run.id,
              thread: String(data.get('thread')),
              prompt: String(data.get('prompt')),
              request: request.current,
            })
            if (id) edit({ kind: 'run', id })
          }}
        >
          <label>
            담당 봇
            <Dropdown name="thread">
              {targets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Dropdown>
          </label>
          <label>
            전달할 내용
            <textarea data-first name="prompt" required rows={6} maxLength={12000} />
          </label>
          <p className="hint">직접 작성한 내용만 전달합니다. 대상 봇의 지침과 권한으로 승인 후 실행합니다.</p>
          <button disabled={busy} className="primary">
            승인 요청 만들기
          </button>
        </form>
      )}
    </Dialog>
  )
}
