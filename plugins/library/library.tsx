import { useMemo, useState, type ReactNode } from 'react'
import {
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  Code2,
  LayoutGrid,
  PanelsTopLeft,
  RefreshCw,
  Search,
} from 'lucide-react'
import { Icon, Time, useOrbit } from '../../web/ui.tsx'
import { CopyText } from '../../web/reply.tsx'
import { usePi } from '../../web/pi-controls.tsx'
import { focusRun } from '../../web/preferences.ts'
import { VisualContext } from '../../web/visual-host.tsx'
import { desktopVisual } from '../../web/visual-image.ts'
import { Interactive } from '../../web/intelligence.tsx'
import { artifactBlocks } from './artifacts.ts'

function Library({
  title,
  query,
  search,
  action,
  children,
}: {
  title: string
  query: string
  search: (value: string) => void
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <article className="page rail-library">
      <header>
        <h1>{title}</h1>
        {action}
      </header>
      <label className="library-search">
        <Search size={15} aria-hidden />
        <input
          type="search"
          aria-label={title + ' 검색'}
          placeholder="검색"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      {children}
    </article>
  )
}

export function Skills() {
  const { state, go } = useOrbit()
  const { data, busy, problem, reload } = usePi()
  const [query, search] = useState('')
  const skills = data?.commands.filter((c) => c.source === 'skill') ?? []
  const shown = skills.filter((c) =>
    (c.name + ' ' + c.description).toLowerCase().includes(query.trim().toLowerCase()),
  )
  return (
    <Library
      title="스킬"
      query={query}
      search={search}
      action={
        <>
          <Icon label="새로고침" onClick={reload} disabled={state.mode === 'offline' || busy}>
            <RefreshCw className={busy ? 'spin' : ''} />
          </Icon>
          <button className="plain" onClick={() => go('settings', 'skills')}>
            스킬 및 MCP <ArrowUpRight />
          </button>
        </>
      }
    >
      {state.mode === 'offline' ? (
        <p className="library-note">로컬 Pi 모드에 연결하면 설치된 스킬과 슬래시 명령을 조회합니다.</p>
      ) : problem ? (
        <p role="alert" className="library-note">
          Pi 스킬 목록을 읽지 못했습니다.
        </p>
      ) : !data ? (
        <p role="status" className="library-note">
          불러오는 중…
        </p>
      ) : !skills.length ? (
        <p className="library-note">불러온 스킬 명령이 없습니다.</p>
      ) : !shown.length ? (
        <p className="library-note">검색 결과가 없습니다.</p>
      ) : (
        <>
          <h2>
            설치된 스킬 <small>{shown.length}</small>
          </h2>
          {shown.map((c) => (
            <div className="library-row" key={c.name}>
              <BookOpen aria-hidden />
              <div>
                <b>{c.name.replace(/^skill:/, '')}</b>
                <p>{c.description}</p>
                <code>/{c.name}</code>
              </div>
              <CopyText text={'/' + c.name} label="명령어 복사" />
            </div>
          ))}
        </>
      )}
    </Library>
  )
}

export function Artifacts() {
  const { state, go, earlier } = useOrbit()
  const [query, search] = useState('')
  const [open, select] = useState('')
  const blocks = useMemo(() => {
    const threads = new Map(state.threads.map((t) => [t.id, t]))
    return state.runs.toReversed().flatMap((run) => {
      const thread = threads.get(run.thread)
      if (run.phase !== 'done' || !run.result || !thread || thread.archived) return []
      return artifactBlocks(run.result).map((block, i) => ({
        ...block,
        run,
        id: run.id + ':' + i,
        origin: [thread.project, thread.name].filter(Boolean).join(' · '),
        title: block.widget?.title || run.title || run.prompt.split('\n', 1)[0].slice(0, 100),
      }))
    })
  }, [state.runs, state.threads])
  const match = (text: string) => text.toLowerCase().includes(query.trim().toLowerCase())
  const pages = (state.pages ?? []).filter((p) => match(p.project + ' ' + p.name))
  const shown = blocks.filter((b) => match(b.title + ' ' + b.origin + ' ' + b.language))
  return (
    <Library title="아티팩트" query={query} search={search}>
      {pages.length > 0 && (
        <section>
          <h2>
            프로젝트 앱 <small>{pages.length}</small>
          </h2>
          {pages.map((p) => (
            <button key={p.id} className="plain library-row" onClick={() => go('page', p.id)}>
              <LayoutGrid />
              <span>
                <b>{p.name}</b>
                <small>{p.project}</small>
              </span>
              <ArrowUpRight />
            </button>
          ))}
        </section>
      )}
      {shown.length > 0 && (
        <section>
          <h2>
            대화 결과물 <small>{shown.length}</small>
          </h2>
          {shown.map(({ run, id, origin, title, widget, text, language }) => {
            const expanded = open === id
            return (
              <div key={id}>
                <button
                  className="plain library-row"
                  aria-expanded={expanded}
                  onClick={() => select(expanded ? '' : id)}
                >
                  {widget ? <PanelsTopLeft /> : <Code2 />}
                  <span>
                    <b>{title}</b>
                    <small>
                      {widget ? '대화형 답변' : language || '코드'} · {origin}
                    </small>
                  </span>
                  <Time at={run.finished ?? run.created} />
                  <ChevronRight />
                </button>
                {expanded && (
                  <div className="library-preview">
                    {widget ? (
                      <VisualContext.Provider value={{ image: (source) => desktopVisual(run.id, source) }}>
                        <Interactive spec={widget} enabled={state.intelligence !== false} />
                      </VisualContext.Provider>
                    ) : (
                      <pre>
                        <code>{text}</code>
                      </pre>
                    )}
                    <footer>
                      <CopyText text={text} label="코드 복사" />
                      <button className="plain" onClick={() => focusRun(run.thread, run.id)}>
                        대화 열기 <ArrowUpRight />
                      </button>
                    </footer>
                  </div>
                )}
              </div>
            )
          })}
        </section>
      )}
      {!pages.length && !shown.length && (
        <p className="library-note">
          {query.trim()
            ? '검색 결과가 없습니다.'
            : '프로젝트 앱과 대화에서 만든 시안, 차트, 코드가 여기에 표시됩니다.'}
        </p>
      )}
      {state.earlier && (
        <button className="plain more" onClick={earlier}>
          이전 기록 더 보기
        </button>
      )}
    </Library>
  )
}
