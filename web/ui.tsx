import { forThread } from '../shared/preferences.ts'
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentPropsWithRef,
  type MouseEvent,
  type ReactNode,
} from 'react'
import {
  Check,
  ChevronRight,
  Layers3,
  LoaderCircle,
  MessagesSquare,
  Monitor,
  Plus,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react'
import { Mark, ProjectMark } from './marks.tsx'
import {
  active,
  type Command,
  type Group,
  type Project,
  type Thread,
  type Automation,
  type Run,
  type View,
} from '../shared/model.ts'

import type { Screen } from '../shared/plugins.ts'
import { destinations } from './navigation.tsx'
export type Page = 'setup' | Screen
import { roomMembers } from '../shared/rooms.ts'
export type Sheet =
  | { kind: 'projectSettings'; project: string }
  | { kind: 'room'; room?: Thread; initial?: string[] }
  | { kind: 'model' | 'usage'; thread: Thread }
  | {
      kind: 'staff'
      staff?: Thread
      project?: string
      inviteToRoom?: string
      offer?: import('../shared/model.ts').BotOffer
    }
  | { kind: 'rename'; thread: Thread }
  | { kind: 'automation'; automation?: Automation; thread?: string }
  | { kind: 'pack'; pack?: string }
  | { kind: 'group'; group?: Group; parent?: string }
  | { kind: 'project'; project?: Project; parent?: string }
  | { kind: 'session'; configure?: boolean; project?: string; surface?: 'terminal' | 'chat' }
  | { kind: 'nativeTarget'; app: string | null; agent: boolean; select: (app: string) => void }
  | { kind: 'messageFile'; name: string; text: string }
  | { kind: 'search'; thread?: string; query?: string }
  | { kind: 'delegate'; run: Run }
  | { kind: 'switch' }
  | { kind: 'run'; id: string }

export const Context = createContext<{
  state: View
  historyThread?: string
  connected: boolean
  refresh: () => void
  page: Page
  sheet: Sheet | null
  current?: string
  focus?: string
  showThreads: () => void
  go: (page: Page, id?: string, tool?: import('../shared/layout.ts').ToolTab) => void
  tool?: import('../shared/layout.ts').ToolTab
  edit: (sheet: Sheet | null) => void
  execute: (command: Command) => Promise<string>
  busy: boolean
  error: string
  clear: () => void
  earlier: () => void
  closeSettings?: () => void
  passive?: boolean
} | null>(null)
export const useOrbit = () => useContext(Context)!
export const roleOf = (thread: Thread) =>
  thread.kind === 'room'
    ? '단체방'
    : thread.main
      ? '메인 봇'
      : thread.kind === 'staff'
        ? '봇'
        : thread.project
          ? '프로젝트 대화'
          : '개인 대화'

export function Avatar({ thread }: { thread: Thread }) {
  const { state } = useOrbit()
  const project = state.projects.find((p) => p.id === thread.project)
  if (thread.kind === 'room')
    return (
      <span aria-hidden className={'avatar room-avatar' + (thread.paused ? ' paused' : '')}>
        {roomMembers(thread, state.threads)
          .slice(0, 2)
          .map((b) => (
            <span key={b.id}>
              <Mark value={b.icon} seed={b.name} />
            </span>
          ))}
      </span>
    )
  return (
    <span aria-hidden className={'avatar' + (thread.paused ? ' paused' : '')}>
      {thread.kind === 'project' && !project ? (
        <Mark project value="10:9" seed={thread.name} />
      ) : thread.kind === 'project' && project ? (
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
}: ComponentPropsWithRef<'button'> & { label: string }) {
  return (
    <button type="button" className="icon" aria-label={label} data-tip={label} {...props}>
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

// A press on ::backdrop is reported by the dialog itself, as are one on its border and a drag that
// began inside it. Only a press that starts and ends outside the box dismisses the window.
export function outside(e: MouseEvent<HTMLDialogElement>) {
  if (e.target !== e.currentTarget) return false
  const box = e.currentTarget.getBoundingClientRect()
  return e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom
}
// What the user can fill in. Typed input is not thrown away by a press outside the window.
const answers = (el: HTMLElement) =>
  [...el.querySelectorAll<HTMLInputElement>('form input, form textarea, form select')].map((f) =>
    f.type === 'checkbox' || f.type === 'radio' ? String(f.checked) : f.value,
  )

export function Dialog({
  title,
  close,
  beforeClose,
  unsaved = false,
  children,
}: {
  title: string
  close?: () => void
  beforeClose?: () => Promise<boolean>
  unsaved?: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const { edit, busy } = useOrbit()
  const finish = close ?? (() => edit(null))
  const opened = useRef({ answers: '', button: null as HTMLElement | null })
  const pressed = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  const [nudge, point] = useState(false)
  async function dismiss() {
    const el = ref.current
    if (!el || busy || el.hasAttribute('data-closing')) return
    if (beforeClose && (!(await beforeClose()) || !el.isConnected)) return
    if (el.closest('.less-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches) return finish()
    el.setAttribute('data-closing', '')
    const exit = el.animate(
      [
        { opacity: 1, transform: 'scale(1)' },
        { opacity: 0, transform: 'scale(.95)' },
      ],
      { duration: 150, easing: 'ease-in', fill: 'forwards' },
    )
    exit.onfinish = () => {
      if (el.isConnected) finish()
    }
  }
  useEffect(() => {
    const el = ref.current!
    opened.current = {
      answers: JSON.stringify(answers(el)),
      button: document.activeElement instanceof HTMLElement ? document.activeElement : null,
    }
    el.showModal()
    el.querySelector<HTMLElement>('[data-first]')?.focus()
    return () => {
      window.clearTimeout(timer.current)
      el.close()
      // The window is detached before this runs, so the browser cannot return focus by itself.
      const button = opened.current.button
      if (document.activeElement === document.body && button?.isConnected)
        button.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="sheet-title"
      onPointerDown={(e) => {
        pressed.current = outside(e)
      }}
      onClick={(e) => {
        const backdrop = pressed.current
        pressed.current = false
        if (!backdrop || !outside(e) || busy) return
        if (unsaved || JSON.stringify(answers(e.currentTarget)) !== opened.current.answers) {
          // 취소 and 창 닫기 still discard it; an outside press only points at them.
          point(true)
          window.clearTimeout(timer.current)
          timer.current = window.setTimeout(() => point(false), 900)
          return
        }
        dismiss()
      }}
      onCancel={(e) => {
        // A cancelled file picker also dispatches a bubbling cancel event.
        if (e.target !== e.currentTarget) return
        e.preventDefault()
        dismiss()
      }}
    >
      <header>
        <h2 id="sheet-title">{title}</h2>
        <Icon label="창 닫기" disabled={busy} data-nudge={nudge || undefined} onClick={dismiss}>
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
      <button
        type="button"
        disabled={busy}
        onClick={(e) => {
          const dialog = e.currentTarget.closest('dialog')
          if (dialog) dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
          else edit(null)
        }}
      >
        취소
      </button>
      <button className="primary" disabled={disabled || busy}>
        {busy && <LoaderCircle className="spin" />}
        {label}
      </button>
    </footer>
  )
}

type SwitchItem = {
  id: string
  group: string
  label: string
  meta?: string
  shortcut?: string
  status?: 'running' | 'approval'
  icon: ReactNode
  click: () => void
}
export function Switcher() {
  const { state, go, edit, showThreads } = useOrbit()
  const [query, set] = useState('')
  const [index, select] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const awaiting = state.runs.filter((r) => r.phase === 'approval').toReversed()
  const all: SwitchItem[] = [
    ...awaiting.map((r) => {
      const owner = state.threads.find((t) => t.id === r.thread)
      return {
        id: 'approval-' + r.id,
        group: '승인 대기',
        label: r.title || r.prompt.slice(0, 40),
        meta: owner?.name,
        status: 'approval' as const,
        icon: <ShieldCheck />,
        click: () => edit({ kind: 'run', id: r.id }),
      }
    }),
    ...destinations({ go, showThreads }).map(({ id, label, icon: Symbol, run, shortcut }) => ({
      id: 'nav-' + id,
      group: '바로가기',
      label,
      icon: <Symbol />,
      click: run,
      shortcut,
    })),
    ...state.threads
      .filter((t) => !t.archived)
      .map((t) => {
        const isRunning = state.runs.some((r) => r.thread === t.id && active(r.phase))
        const isWaiting = state.runs.some((r) => r.thread === t.id && r.phase === 'approval')
        return {
          id: 'thread-' + t.id,
          group: t.kind === 'room' ? '단체방' : t.kind === 'staff' ? '봇' : '프로젝트 대화',
          label: t.name,
          meta:
            t.kind === 'room'
              ? '참여 봇 ' + t.members?.length
              : (t.project ?? (t.main ? '메인 봇' : t.kind === 'staff' ? '전용 폴더' : '개인 대화')),
          status: isRunning ? ('running' as const) : isWaiting ? ('approval' as const) : undefined,
          icon: <Avatar thread={t} />,
          click: () => go('thread', t.id),
        }
      }),
    ...state.projects.map((p) => ({
      id: 'proj-' + p.id,
      group: '프로젝트',
      label: p.id,
      meta: p.group_id ?? undefined,
      icon: <ProjectMark project={p} />,
      click: () => go('project', p.id),
    })),
    ...state.groups.map((g) => ({
      id: 'grp-' + g.id,
      group: '그룹',
      label: g.id,
      meta: g.parent ?? undefined,
      icon: <Layers3 />,
      click: () => go('group', g.id),
    })),
    {
      id: 'search-contents',
      group: '검색',
      label: query ? '“' + query + '” 전체 대화에서 찾기' : '전체 대화 내용 검색',
      icon: <Search />,
      click: () => edit({ kind: 'search', query }),
    },
    {
      id: 'act-session',
      group: '만들기',
      label: '새 대화 시작',
      icon: <Plus />,
      click: () => edit({ kind: 'session' }),
    },
    {
      id: 'act-room',
      group: '만들기',
      label: '새 단체방',
      icon: <MessagesSquare />,
      click: () => edit({ kind: 'room' }),
    },
    {
      id: 'act-bot',
      group: '만들기',
      label: '봇 추가',
      icon: <Plus />,
      click: () => edit({ kind: 'staff' }),
    },
    {
      id: 'act-proj',
      group: '만들기',
      label: '프로젝트 연결',
      icon: <Plus />,
      click: () => edit({ kind: 'project' }),
    },
    {
      id: 'act-auto',
      group: '만들기',
      label: '자동화 만들기',
      icon: <Plus />,
      click: () => edit({ kind: 'automation' }),
    },
    {
      id: 'act-access',
      group: '도구',
      label: '앱 제어 권한 설정',
      icon: <Monitor />,
      click: () => go('settings', 'access'),
    },
    {
      id: 'act-setup',
      group: '도구',
      label: '시작 안내',
      icon: <ChevronRight />,
      click: () => go('setup'),
    },
  ]
  const q = query.trim().toLowerCase()
  const items = q
    ? all.filter((o) => o.label.toLowerCase().includes(q) || (o.meta && o.meta.toLowerCase().includes(q)))
    : all
  const activeIndex = items.length ? Math.min(index, items.length - 1) : 0
  useEffect(() => {
    select(0)
  }, [q])
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])
  const groups: { name: string; rows: { item: SwitchItem; flat: number }[] }[] = []
  items.forEach((item, flat) => {
    const last = groups.at(-1)
    if (last && last.name === item.group) last.rows.push({ item, flat })
    else groups.push({ name: item.group, rows: [{ item, flat }] })
  })
  return (
    <Dialog title="빠른 이동">
      <div className="switch-input">
        <Search aria-hidden />
        <input
          data-first
          aria-label="빠른 이동 검색"
          placeholder="봇, 프로젝트, 그룹, 작업 검색…"
          value={query}
          onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'ArrowDown' && items.length) {
              e.preventDefault()
              select((i) => (i + 1) % items.length)
            } else if (e.key === 'ArrowUp' && items.length) {
              e.preventDefault()
              select((i) => (i - 1 + items.length) % items.length)
            } else if (e.key === 'Enter') {
              e.preventDefault()
              items[activeIndex]?.click()
            }
          }}
        />
      </div>
      <div className="switch-list" ref={listRef} role="listbox" aria-label="이동 항목">
        {groups.map((g) => (
          <div className="switch-group" key={g.name}>
            <div className="switch-heading">{g.name}</div>
            {g.rows.map(({ item, flat }) => (
              <button
                key={item.id}
                role="option"
                aria-selected={flat === activeIndex}
                onMouseEnter={() => select(flat)}
                onClick={item.click}
              >
                {item.icon}
                <span className="switch-label truncate">{item.label}</span>
                {item.status === 'running' && <span className="pulse" aria-label="실행 중" />}
                {item.status === 'approval' && <span className="dot-approval" aria-label="승인 대기" />}
                {item.meta && <small className="switch-meta truncate">{item.meta}</small>}
                {item.shortcut ? <kbd>{item.shortcut}</kbd> : <ChevronRight />}
              </button>
            ))}
          </div>
        ))}
        {!items.length && <p className="switch-empty">일치하는 항목이 없습니다.</p>}
      </div>
      <div className="switch-hints" aria-hidden="true">
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd> 이동
        </span>
        <span>
          <kbd>Enter</kbd> 열기
        </span>
        <span>
          <kbd>Esc</kbd> 닫기
        </span>
      </div>
    </Dialog>
  )
}

export function Review({ run, redirect }: { run: Run; redirect?: () => void }) {
  const { execute, edit, busy, state } = useOrbit()
  async function decide(decision: 'approve' | 'reject') {
    if (await execute({ type: 'run.review', id: run.id, revision: run.revision, decision })) {
      edit(null)
      return true
    }
    return false
  }
  const thread = state.threads.find((t) => t.id === run.thread)!
  const grants = forThread(state, thread)
  return (
    <div className="review-box">
      {run.context && (
        <details className="context">
          <summary>
            <ChevronRight />
            적용 지침과 작업 위치
          </summary>
          <pre>{run.context}</pre>
        </details>
      )}
      <div className="review-footer">
        <p className="hint">
          승인 시 {thread.name} · {run.isolated ? '별도 세션에서 실행' : '기존 대화에서 실행'} ·{' '}
          {run.isolated
            ? '도구 없음'
            : run.connector
              ? 'MCP 조회 1회만 허용'
              : state.mode === 'preview'
                ? '미리보기 · 외부 도구 없음'
                : '코딩 도구: ' + (grants.tools.join(', ') || '없음')}
          {run.native_app ? ' · 앱 제어 요청' : ''}
          {run.parent_run ? ' · 위임 ' + run.depth + '단계' : ''}
        </p>
        <div className="actions">
          {redirect && (
            <button
              className="plain"
              disabled={busy}
              onClick={async () => {
                if (await decide('reject')) redirect()
              }}
            >
              거절하고 문구 수정
            </button>
          )}
          <button disabled={busy} onClick={() => void decide('reject')}>
            거절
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
      </div>
    </div>
  )
}
