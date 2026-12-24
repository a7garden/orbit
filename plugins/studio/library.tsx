import { useState, type ReactNode } from 'react'
import { ArrowUp, ChevronLeft, Plus, Settings2 } from 'lucide-react'
import { Dialog, useOrbit } from '../../web/ui.tsx'
import { Dropdown } from '../../web/dropdown.tsx'
import { useResource } from '../../web/resource.ts'
import type { PageContent, ProjectApp } from '../../shared/model.ts'
import { symbols, type Design, type Library } from './contract.ts'
import { AppIcon, symbolFor } from './icons.tsx'
import { BundleImport, Features, Connections, Plans, downloadBundle } from './services.tsx'
import { AppFrame } from './frame.tsx'
import './studio.css'

type Props = { project: string; page?: PageContent; children?: ReactNode }
function Request({
  project,
  parent,
  library,
  install,
}: {
  project: string
  parent?: string
  library: Library
  install?: boolean
}) {
  const { state, execute, busy, edit } = useOrbit()
  const [text, write] = useState('')
  const [chosen, choose] = useState('')
  const candidates = state.threads.filter(
    (t) => t.project === project && !t.archived && !t.paused && t.kind !== 'room',
  )
  const agent = candidates.find((t) => t.id === chosen) ?? candidates[0]
  const req = library.request
  const phase = state.runs.find((r) => r.id === req?.id)?.phase ?? req?.phase
  const pending = phase && ['starting', 'queued', 'running', 'approval'].includes(phase)
  const offline = state.mode === 'offline'
  const label = parent ? '수정 요청' : '앱 만들기 요청'
  const [adapt, customize] = useState(!!install)
  return (
    <>
      <form
        className="app-request"
        onSubmit={async (e) => {
          e.preventDefault()
          if ((!adapt && !text.trim()) || busy || pending || offline) return
          const thread = agent?.id ?? (await execute({ type: 'project.session', project, name: '앱 만들기' }))
          if (
            thread &&
            (await execute({
              type: 'studio.generate',
              project,
              thread,
              request: crypto.randomUUID(),
              prompt: text.trim() || '대상 프로젝트에 맞게 앱 설정과 초기 화면을 준비해 주세요.',
              adapt,
              screen: true,
              parent,
            }))
          )
            write('')
        }}
      >
        {parent && (
          <div className="app-adapt">
            <button type="button" className="plain" aria-pressed={adapt} onClick={() => customize(true)}>
              맞춤 설치
            </button>
            <button type="button" className="plain" aria-pressed={!adapt} onClick={() => customize(false)}>
              앱 수정
            </button>
          </div>
        )}
        {adapt && (
          <small>
            {project}의 프로젝트·그룹 지침과 페이지 이름을 에이전트에게 보냅니다. 원본 프로젝트의 데이터는
            복사하지 않습니다.
          </small>
        )}
        <textarea
          data-first
          aria-label={adapt ? '설치할 때 반영할 설정' : label}
          rows={2}
          maxLength={4000}
          placeholder={
            adapt
              ? '원하는 설정이 있다면 알려 주세요.'
              : parent
                ? '어떻게 바꿀까요?'
                : '에이전트에게 필요한 앱을 설명해 주세요.'
          }
          value={text}
          onChange={(e) => write(e.target.value)}
        />
        <div>
          {candidates.length > 1 ? (
            <Dropdown
              aria-label="앱을 만들 에이전트"
              value={agent.id}
              onChange={(e) => choose(e.target.value)}
            >
              {candidates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Dropdown>
          ) : (
            <small>{agent?.name ?? '새 대화로 요청'}</small>
          )}
          <button
            type="submit"
            className={adapt ? 'primary app-install' : 'primary'}
            title={adapt ? '맞춤 설치 요청' : label}
            aria-label={adapt ? '맞춤 설치 요청' : label}
            disabled={busy || !!pending || offline || (!adapt && !text.trim())}
          >
            {adapt ? '설치안 만들기' : <ArrowUp size={16} />}
          </button>
        </div>
      </form>
      {offline && <p className="hint">앱 제작을 요청하려면 Pi를 연결하세요.</p>}
      {req && pending && (
        <button className="plain app-pending" onClick={() => edit({ kind: 'run', id: req.id })}>
          {phase === 'approval' ? '승인 요청 보기' : '앱 만드는 중…'} · {req.prompt.slice(0, 40)}
        </button>
      )}
      {req && (req.error || phase === 'failed') && (
        <p role="alert">{req.error ?? '앱을 만들지 못했습니다. 작업 기록을 확인하세요.'}</p>
      )}
    </>
  )
}
function Catalog({
  project,
  library,
  pick,
}: {
  project: string
  library: Library
  pick: (id: string) => void
}) {
  const { state, execute, go, busy } = useOrbit()
  const apps = useResource<ProjectApp[]>('apps?' + new URLSearchParams({ project }), state.studioRevision)
  const [query, set] = useState('')
  const list =
    apps?.data?.flatMap((a) =>
      a.actions
        .filter((d) => !(d.kind === 'canvas' && d.id === 'canvas' && /^canvas-[a-f0-9-]{36}$/.test(a.id)))
        .map((d) => ({ a, d })),
    ) ?? []
  const shown = list.filter(({ a, d }) =>
    (a.name + ' ' + d.name).toLowerCase().includes(query.toLowerCase().trim()),
  )
  return (
    <>
      <Request project={project} library={library} />
      {library.plans.map((plan) => (
        <button key={plan.id} className="plain" onClick={() => pick(plan.release)}>
          설치안 검토 · {plan.name}
        </button>
      ))}
      {library.drafts.length > 0 && (
        <>
          <h3>검토할 앱</h3>
          <div className="app-grid">
            {library.drafts.map((d) => (
              <button key={d.id} onClick={() => pick(d.id)}>
                <AppIcon icon={d.icon ?? d.name} />
                <span>{d.name}</span>
              </button>
            ))}
          </div>
        </>
      )}
      <div className="app-list-heading">
        <h3>사용 가능한 앱</h3>
        {list.length > 8 && (
          <input
            type="search"
            aria-label="앱 검색"
            placeholder="검색"
            value={query}
            onChange={(e) => set(e.target.value)}
          />
        )}
      </div>
      {apps?.failed ? (
        <p role="alert">앱을 불러오지 못했습니다.</p>
      ) : !apps?.data ? (
        <p>불러오는 중…</p>
      ) : !shown.length ? (
        <p>일치하는 앱이 없습니다.</p>
      ) : null}
      <div className="app-grid">
        {shown.map(({ a, d }) => {
          const release = library.releases.find((r) => r.app === a.id && r.action === d.id)
          const used = library.used[a.id + '/' + d.id]?.filter((p) => p !== project) ?? []
          return (
            <button
              key={a.id + '/' + d.id}
              disabled={busy}
              title={d.name}
              onClick={async () => {
                if (release) return pick(release.id)
                const id = await execute({
                  type: 'page.create',
                  project,
                  app: a.id,
                  action: d.id,
                  name: d.name,
                })
                if (id) go('page', id)
              }}
            >
              <AppIcon icon={release?.icon ?? a.id} />
              <span>{d.name}</span>
              {!!used.length && (
                <small title={used.join(', ')}>
                  {used[0]}
                  {used.length > 1 ? ' 외 ' + (used.length - 1) : ''}
                </small>
              )}
            </button>
          )
        })}
      </div>
      <BundleImport project={project} />
    </>
  )
}
function Review({
  project,
  page,
  library,
  value,
  draft,
  pick,
  close,
}: {
  project: string
  page?: PageContent
  library: Library
  value: Design
  draft: boolean
  pick: (id: string) => void
  close: () => void
}) {
  const { execute, busy, go } = useOrbit()
  const [name, rename] = useState(value.name)
  const [html, write] = useState(value.html)
  const [preview, show] = useState(value.html)
  const [icons, toggle] = useState(false)
  const iconKey = value.icon ?? library.releases.find((r) => r.id === value.id)?.app ?? value.name
  const [icon, setIcon] = useState(symbols[symbolFor(iconKey)])
  const changed = html !== value.html || name !== value.name || icon !== symbols[symbolFor(iconKey)]
  const pinned = library.bindings[page?.id ?? 'home']
  const identity = library.releases.find((d) => d.id === value.id)
  const variants = identity
    ? library.releases.filter((d) => d.app === identity.app && d.action === identity.action)
    : []
  const parent = draft ? (value.parent ?? undefined) : value.id
  async function useVersion(mode: 'open' | 'bind' | 'copy') {
    let release = value.id
    if (draft || changed || mode === 'copy') {
      release = await execute({
        type: 'studio.publish',
        project,
        name,
        html,
        parent,
        icon,
        methods: value.methods,
        origins: value.origins,
        copy: mode === 'copy',
        draft: draft ? value.id : undefined,
      })
      if (!release) return
    }
    if (mode === 'bind') {
      if (await execute({ type: 'studio.bind', project, page: page?.id, release, previous: pinned ?? null }))
        close()
      return
    }
    const id = await execute({ type: 'studio.open', project, release, name })
    if (id) {
      close()
      go('page', id)
    }
  }
  const disabled = busy || !name.trim() || !html.trim() || preview !== html
  return (
    <>
      <div className="app-identity">
        <button
          className="plain"
          aria-label="앱 아이콘 변경"
          aria-expanded={icons}
          onClick={() => toggle(!icons)}
        >
          <AppIcon icon={icon} />
        </button>
        <input aria-label="앱 이름" value={name} onChange={(e) => rename(e.target.value)} maxLength={72} />
        <button
          disabled={disabled}
          className={page || draft || changed ? 'primary' : ''}
          onClick={() => void useVersion(page ? 'bind' : 'open')}
        >
          {page ? '적용' : draft || changed ? '저장하고 열기' : '그대로 설치'}
        </button>
      </div>
      {icons && (
        <div className="app-icons">
          {symbols.map((s) => (
            <button
              className="plain"
              aria-label={'아이콘 ' + s}
              aria-pressed={s === icon}
              key={s}
              onClick={() => {
                setIcon(s)
                toggle(false)
              }}
            >
              <AppIcon icon={s} />
            </button>
          ))}
        </div>
      )}
      <AppFrame
        preview
        key={preview}
        html={preview}
        project="미리보기"
        provider={library.releases.find((d) => d.id === parent)?.provider}
      />
      <p className="hint">
        {draft || changed
          ? '저장하면 모든 프로젝트에서 이 앱을 사용할 수 있습니다. 코드에 비밀이나 개인 정보를 넣지 마세요.'
          : '미리보기의 입력은 저장되지 않습니다.'}
      </p>
      {variants.length > 1 &&
        variants.some(
          (r) => r !== variants[0] && library.installations[r.id]?.some((p) => p !== project),
        ) && (
          <label>
            가져올 버전
            <select value={value.id} onChange={(e) => pick(e.target.value)}>
              {variants.map((r, i) => (
                <option key={r.id} value={r.id}>
                  {i === 0 ? '최신 · ' : ''}
                  {r.name} · {library.installations[r.id]?.join(', ') || r.id.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
        )}
      <Features app={value} />
      {!draft && <Plans project={project} app={value} library={library} close={close} />}
      {page && (
        <p className="hint">
          적용하면 이 페이지의 데이터와 앱 상태를 읽고{' '}
          {page.definition.kind === 'board'
            ? '보드 항목을 추가·수정·삭제할 수 있습니다.'
            : '앱 상태를 저장할 수 있습니다.'}
        </p>
      )}
      {!draft && (
        <>
          <Request project={project} parent={value.id} library={library} install={!page} />
          {library.drafts
            .filter((d) => d.parent === value.id)
            .map((d) => (
              <button key={d.id} onClick={() => pick(d.id)}>
                수정안 검토 · {d.name}
              </button>
            ))}
        </>
      )}
      <div className="app-options">
        <button onClick={() => downloadBundle({ ...value, name, html, icon })}>패키지 내보내기</button>
        {!page && !value.methods?.length && (
          <button disabled={disabled} onClick={() => void useVersion('bind')}>
            프로젝트 기본 화면으로 지정
          </button>
        )}
        {!draft && (
          <button disabled={disabled} onClick={() => void useVersion('copy')}>
            복사해서 열기
          </button>
        )}
        {draft && (
          <button
            disabled={busy}
            onClick={async () => {
              if (await execute({ type: 'studio.dismiss', project, draft: value.id })) close()
            }}
          >
            초안 삭제
          </button>
        )}
      </div>
      <details>
        <summary>코드와 버전</summary>
        <Dropdown aria-label="앱 버전" value={draft ? '' : value.id} onChange={(e) => pick(e.target.value)}>
          {draft && <option value="">초안</option>}
          {library.releases.map((d) => (
            <option value={d.id} key={d.id}>
              {d.name} · {d.created ? new Date(d.created).toLocaleString() : '기본 제공'}
            </option>
          ))}
        </Dropdown>
        <textarea
          aria-label="HTML"
          rows={8}
          spellCheck={false}
          value={html}
          onChange={(e) => write(e.target.value)}
          maxLength={65536}
        />
        <button disabled={!html.trim()} onClick={() => show(html)}>
          미리보기 갱신
        </button>
      </details>
    </>
  )
}
function AppDialog({
  project,
  page,
  library,
  close,
}: {
  project: string
  page?: PageContent
  library: Library
  close: () => void
}) {
  const [selection, pick] = useState(page ? (library.bindings[page.id] ?? '') : '')
  const draft = library.drafts.find((d) => d.id === selection)
  const source = useResource<Design>(selection && !draft ? 'studio/' + selection : undefined, selection)
  const value = draft ?? source?.data
  const { error } = useOrbit()
  return (
    <Dialog title={selection ? '앱 미리보기' : page ? '앱 선택' : '앱 추가'} close={close}>
      <div className="app-dialog">
        {selection && (
          <button className="plain app-back" onClick={() => pick('')}>
            <ChevronLeft size={14} />앱 목록
          </button>
        )}
        {error && <p role="alert">{error}</p>}
        {!selection ? (
          <Catalog project={project} library={library} pick={pick} />
        ) : value ? (
          <Review
            key={selection}
            project={project}
            page={page}
            value={value}
            draft={!!draft}
            library={library}
            pick={pick}
            close={close}
          />
        ) : (
          <p>{source?.failed ? '버전을 불러오지 못했습니다.' : '불러오는 중…'}</p>
        )}
      </div>
    </Dialog>
  )
}
export function Viewer({ project, page, children }: Props) {
  const { state, execute, busy, go } = useOrbit()
  const [open, show] = useState(false)
  const result = useResource<Library>(
    'studio?' + new URLSearchParams(page ? { project, page: page.id } : { project }),
    state.studioRevision,
  )
  const library = result?.data
  const pinned = library?.bindings[page?.id ?? 'home']
  const current = useResource<Design>(pinned ? 'studio/' + pinned : undefined, pinned)
  const pages = state.pages?.filter((p) => p.project === project) ?? []
  const drafts = (library?.drafts.length ?? 0) + (library?.plans.length ?? 0)
  return (
    <>
      {!page && (
        <div className="subhead">
          <h2>앱</h2>
          {(pages.length > 0 || drafts > 0) && (
            <button className="plain" onClick={() => show(true)}>
              <Plus />앱 추가{drafts ? ' · 초안 ' + drafts : ''}
            </button>
          )}
        </div>
      )}
      {(page || pinned) && (
        <div className="app-options">
          {page && (
            <button className="plain" onClick={() => show(true)}>
              <Settings2 size={14} />앱 관리{drafts ? ' · 초안 ' + drafts : ''}
            </button>
          )}
          {pinned && (
            <button
              disabled={busy}
              className="plain"
              onClick={() =>
                void execute({
                  type: 'studio.bind',
                  project,
                  page: page?.id,
                  previous: pinned,
                  release: null,
                })
              }
            >
              기본 화면
            </button>
          )}
        </div>
      )}
      {open && library && (
        <AppDialog project={project} page={page} library={library} close={() => show(false)} />
      )}
      {result?.failed || current?.failed ? <p role="alert">앱을 불러올 수 없습니다.</p> : null}
      {pinned && current?.data ? (
        <>
          {library && (
            <Connections project={project} target={page?.id} app={current.data} library={library} />
          )}
          <AppFrame
            key={pinned + JSON.stringify(library?.network)}
            network={library?.network}
            setup={library?.setup}
            html={library?.setup?.html ?? current.data.html}
            project={project}
            page={page}
            release={pinned}
            local={library?.local}
          />
          {page?.definition.kind === 'prompt' && children}
        </>
      ) : (!library || pinned) && !result?.failed ? null : (
        children
      )}
      {!page && (
        <div className="app-grid project-launcher">
          {pages.map((p) => (
            <button key={p.id} title={p.name} onClick={() => go('page', p.id)}>
              <AppIcon icon={state.appIcons?.[p.id] ?? p.app} />
              <span>{p.name}</span>
            </button>
          ))}
          {!pages.length && !drafts && (
            <button className="new-app" onClick={() => show(true)}>
              <i>
                <Plus size={22} />
              </i>
              <span>앱 추가</span>
            </button>
          )}
        </div>
      )}
    </>
  )
}
