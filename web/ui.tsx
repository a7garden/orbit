import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react'
import { Check, ChevronRight, Folder, History, Inbox, LoaderCircle, Monitor, Plus, X } from 'lucide-react'
import { Mark, ProjectMark } from './marks.tsx'
import type { Command, Group, Project, Thread, Automation, Run, View } from '../shared/model.ts'

export type Page = 'setup' | 'inbox' | 'history' | 'automation' | 'thread' | 'project' | 'settings' | 'group'
export type Sheet =
  | { kind: 'staff'; staff?: Thread; project?: string }
  | { kind: 'rename'; thread: Thread }
  | { kind: 'automation'; automation?: Automation; thread?: string }
  | { kind: 'pack'; pack?: string }
  | { kind: 'group'; group?: Group; parent?: string }
  | { kind: 'project'; project?: Project; parent?: string }
  | { kind: 'session'; project: string }
  | { kind: 'permissions'; enable: () => void }
  | { kind: 'switch' }
  | { kind: 'run'; id: string }

export const Context = createContext<{
  state: View
  page: Page
  sheet: Sheet | null
  current?: string
  go: (page: Page, id?: string) => void
  edit: (sheet: Sheet | null) => void
  execute: (command: Command) => Promise<string>
  busy: boolean
  error: string
  clear: () => void
  earlier: () => void
} | null>(null)
export const useOrbit = () => useContext(Context)!
export const roleOf = (thread: Thread) => (thread.kind === 'staff' ? '봇' : '프로젝트 대화')

export function Avatar({ thread }: { thread: Thread }) {
  const project = useOrbit().state.projects.find((p) => p.id === thread.project)
  return (
    <span aria-hidden className={'avatar' + (thread.paused ? ' paused' : '')}>
      {thread.kind === 'project' && project ? (
        <ProjectMark project={project} />
      ) : (
        <Mark value={thread.icon} seed={thread.name} />
      )}
    </span>
  )
}
export function Icon({
  label,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" className="icon" aria-label={label} title={label} {...props}>
      {children}
    </button>
  )
}
export function Empty({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <section className="empty">
      <div className="empty-icon">{icon}</div>
      <h2>{title}</h2>
      {children}
    </section>
  )
}
export function Time({ at }: { at: number }) {
  return (
    <time dateTime={new Date(at).toISOString()}>
      {new Intl.DateTimeFormat('ko-KR', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
        timeZone: 'Asia/Seoul',
      }).format(at)}
    </time>
  )
}
export function ErrorNote() {
  const { error, clear } = useOrbit()
  return error ? (
    <div role="alert" className="error">
      {error}
      <Icon label="닫기" onClick={clear}>
        <X />
      </Icon>
    </div>
  ) : null
}

export function Dialog({ title, children }: { title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const { edit, busy } = useOrbit()
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    el.querySelector<HTMLElement>('[data-first]')?.focus()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="sheet-title"
      onCancel={(e) => {
        // A cancelled file picker also dispatches a bubbling cancel event.
        if (e.target !== e.currentTarget) return
        e.preventDefault()
        if (!busy) edit(null)
      }}
    >
      <header>
        <h2 id="sheet-title">{title}</h2>
        <Icon label="창 닫기" disabled={busy} onClick={() => edit(null)}>
          <X />
        </Icon>
      </header>
      <div className="dialog-content">
        {children}
        <ErrorNote />
      </div>
    </dialog>
  )
}

export function Save({ label = '저장', disabled = false }: { label?: string; disabled?: boolean }) {
  const { edit, busy } = useOrbit()
  return (
    <footer className="actions">
      <button type="button" disabled={busy} onClick={() => edit(null)}>
        취소
      </button>
      <button className="primary" disabled={disabled || busy}>
        {busy && <LoaderCircle className="spin" />}
        {label}
      </button>
    </footer>
  )
}

export function Switcher() {
  const { state, go, edit } = useOrbit()
  const [query, set] = useState('')
  const items = [
    { label: '받은함', icon: <Inbox />, click: () => go('inbox') },
    { label: '자동화', icon: <History />, click: () => go('automation') },
    ...state.threads
      .filter((t) => !t.archived)
      .map((t) => ({ label: t.name, icon: <Avatar thread={t} />, click: () => go('thread', t.id) })),
    ...state.projects.map((p) => ({
      label: p.id,
      icon: <ProjectMark project={p} />,
      click: () => go('project', p.id),
    })),
    { label: '봇 추가', icon: <Plus />, click: () => edit({ kind: 'staff' }) },
    { label: '프로젝트 추가', icon: <Plus />, click: () => edit({ kind: 'project' }) },
    { label: '자동화 만들기', icon: <Plus />, click: () => edit({ kind: 'automation' }) },
    { label: 'Mac 권한 설정', icon: <Monitor />, click: () => go('settings', 'access') },
    { label: '시작 안내', icon: <ChevronRight />, click: () => go('setup') },
  ].filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <Dialog title="빠른 이동">
      <input
        data-first
        aria-label="검색"
        placeholder="봇, 프로젝트, 작업 검색"
        value={query}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) items[0]?.click()
        }}
      />
      <div className="switch-list">
        {items.map((item, i) => (
          <button key={i} onClick={item.click}>
            {item.icon}
            <span>{item.label}</span>
            <ChevronRight />
          </button>
        ))}
        {!items.length && <p>검색 결과가 없습니다.</p>}
      </div>
    </Dialog>
  )
}

export function Review({ run }: { run: Run }) {
  const { execute, edit, busy, state } = useOrbit()
  async function decide(decision: 'approve' | 'reject') {
    if (await execute({ type: 'run.review', id: run.id, revision: run.revision, decision })) edit(null)
  }
  const thread = state.threads.find((t) => t.id === run.thread)!
  return (
    <>
      {run.context && (
        <details className="context">
          <summary>적용할 지침과 작업 위치</summary>
          <pre>{run.context}</pre>
        </details>
      )}
      <p className="hint">
        승인하면 {thread.name}의 기존 대화에서 실행합니다. 실행 전 승인만 적용되며, 도구 자체를 제한하지는
        않습니다.
      </p>
      <div className="actions">
        <button disabled={busy} onClick={() => void decide('reject')}>
          반려
        </button>
        <button
          className="primary"
          disabled={busy || !!thread.paused || state.mode === 'offline'}
          onClick={() => void decide('approve')}
        >
          <Check />
          승인 후 실행
        </button>
      </div>
    </>
  )
}
