import { useRef, useState, type ReactNode } from 'react'
import {
  Pin,
  PinOff,
  MailCheck,
  ChevronRight,
  Inbox,
  MessagesSquare,
  Settings,
  Search,
  Check,
  Clock3,
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  MessageCircleQuestion,
  ShieldCheck,
  X,
} from 'lucide-react'
import { phaseLabels } from '../../shared/model.ts'
import { botLabel, botRole } from '../builtin-labels.ts'
import { native, type Snapshot, type Thread } from './bridge.ts'
import { Avatar, shortTime } from './ui.tsx'
import { conversations, inbox, bucket, shortcuts, type Item } from './inbox.ts'
import type { Destination } from './session.tsx'

export type Tab = 'inbox' | 'chats' | 'settings'

export function TabBar({ tab, select, count }: { tab: Tab; select: (tab: Tab) => void; count: number }) {
  return (
    <nav className="tabbar" aria-label="탐색">
      {(
        [
          ['inbox', Inbox, '받은함'],
          ['chats', MessagesSquare, '대화'],
          ['settings', Settings, '설정'],
        ] as const
      ).map(([key, Icon, title]) => (
        <button key={key} onClick={() => select(key)} aria-current={tab === key ? 'page' : undefined}>
          <span>
            <Icon />
            {key === 'inbox' && count > 0 && <b>{count > 99 ? '99+' : count}</b>}
          </span>
          {title}
        </button>
      ))}
    </nav>
  )
}
type Lists = {
  state: Snapshot
  open: (destination: Destination) => void
  pins: string[]
  pin: (id: string) => void
  read: (id: string) => void
}
type Swipe = {
  id: string
  revealed: string
  show: (id: string) => void
  action?: ReactNode
  children: ReactNode
}
function SwipeRow({ id, revealed, show, action, children }: Swipe) {
  const touch = useRef<{ x: number; y: number; active: boolean } | undefined>(undefined)
  const opened = revealed === id
  const prevent = useRef(false)
  return (
    <div
      className="swipe"
      data-revealed={opened}
      onTouchStart={(e) => {
        prevent.current = false
        if (revealed && !opened) show('')
        const p = e.touches[0]
        if (action) touch.current = { x: p.clientX, y: p.clientY, active: false }
      }}
      onTouchMove={(e) => {
        const start = touch.current
        if (!start) return
        const dx = e.touches[0].clientX - start.x,
          dy = e.touches[0].clientY - start.y
        if (!start.active && Math.abs(dy) > 8) {
          touch.current = undefined
          return
        }
        if (Math.abs(dx) > 10) start.active = true
        if (start.active) {
          prevent.current = true
          e.currentTarget.style.setProperty(
            '--swipe',
            Math.max(-95, Math.min(0, (opened ? -82 : 0) + dx)) + 'px',
          )
        }
      }}
      onTouchCancel={(e) => {
        touch.current = undefined
        e.currentTarget.style.removeProperty('--swipe')
      }}
      onTouchEnd={(e) => {
        const start = touch.current
        if (start?.active) show(e.changedTouches[0].clientX - start.x < (opened ? 35 : -35) ? id : '')
        e.currentTarget.style.removeProperty('--swipe')
        touch.current = undefined
      }}
    >
      {action && (
        <div className="swipe-action" inert={!opened} onClick={() => show('')}>
          {action}
        </div>
      )}
      <div
        className="slide"
        onClickCapture={(e) => {
          if (opened || prevent.current) {
            e.stopPropagation()
            show('')
            prevent.current = false
          }
        }}
      >
        {children}
      </div>
    </div>
  )
}

function statusIcon(r: Item) {
  if (r.question) return <MessageCircleQuestion />
  switch (r.phase) {
    case 'approval':
      return <ShieldCheck />
    case 'queued':
      return <Clock3 />
    case 'failed':
    case 'uncertain':
      return <CircleAlert />
    case 'running':
    case 'starting':
      return <LoaderCircle className="spin" />
    case 'done':
      return <CircleCheck />
    default:
      return <Check />
  }
}
function State({ item }: { item: Item }) {
  return (
    <span className="phase" data-tone={bucket(item)}>
      {statusIcon(item)}
      {item.question ? '답변 대기' : phaseLabels[item.phase]}
    </span>
  )
}
export function Feed({
  state,
  open,
  read,
  all,
  pins,
}: { all: () => void } & Pick<Lists, 'state' | 'open' | 'read' | 'pins'>) {
  const [revealed, show] = useState('')
  const items = inbox(state.alerts)
  const threads = new Map(state.threads.map((t) => [t.id, t]))
  const picks = shortcuts(state, pins)
  return (
    <>
      {!items.length && (
        <div className="caught-up">
          <CircleCheck />
          <h2>확인할 작업이 없습니다.</h2>
        </div>
      )}
      {['확인 필요', '문제 발생', '새 답변', '진행 중'].map((title, i) => {
        const group = items.filter((a) => bucket(a) === i)
        if (!group.length) return null
        return (
          <section className="list" key={title}>
            <h2>
              {title}
              <span>{group.length}</span>
            </h2>
            {group.map((r) => {
              const t = threads.get(r.thread)!
              return (
                <SwipeRow
                  key={r.id}
                  id={r.id}
                  revealed={revealed}
                  show={show}
                  action={
                    r.unread && r.phase !== 'approval' ? (
                      <button onClick={() => read(r.id)}>
                        <MailCheck />
                        읽음
                      </button>
                    ) : null
                  }
                >
                  <button className="thread-row" onClick={() => open({ thread: r.thread, focus: r.id })}>
                    <Avatar thread={t} />
                    <span className="row-content">
                      <span className="line">
                        <strong>{botLabel(t)}</strong>
                        <time>{shortTime(r.created)}</time>
                      </span>
                      <span className="summary">{r.summary}</span>
                      <State item={r} />
                    </span>
                    <ChevronRight className="chevron" />
                  </button>
                </SwipeRow>
              )
            })}
          </section>
        )
      })}
      <section className="quick-list">
        <div>
          <h2>바로 열기</h2>
          <button onClick={all}>
            대화 보기
            <ChevronRight />
          </button>
        </div>
        <div className="shortcuts">
          {picks.map((t) => (
            <button key={t.id} onClick={() => open({ thread: t.id })}>
              <Avatar thread={t} />
              <span>
                <strong>{botLabel(t)}</strong>
                <small>{t.project || t.latest?.title || t.latest?.prompt || botRole(t) || t.name}</small>
              </span>
              {pins.includes(t.id) && <Pin className="pin" aria-label="고정" />}
            </button>
          ))}
        </div>
      </section>
    </>
  )
}

export function Chats({
  state,
  open,
  pins,
  pin,
  query,
  search,
}: { query: string; search: (s: string) => void } & Omit<Lists, 'read'>) {
  const [revealed, show] = useState('')
  const sorted = conversations(state.threads, pins, query)
  const byThread = new Map(
    inbox(state.alerts)
      .reverse()
      .map((a) => [a.thread, a]),
  )
  return (
    <>
      <label className="search">
        <Search />
        <input
          type="search"
          value={query}
          onChange={(e) => search(e.target.value)}
          enterKeyHint="search"
          placeholder="대화 또는 프로젝트 검색"
          aria-label="대화 또는 프로젝트 검색"
        />
        {query && (
          <button className="tap" onClick={() => search('')} aria-label="지우기">
            <X />
          </button>
        )}
      </label>
      {!sorted.length && <div className="quiet">검색 결과가 없습니다.</div>}
      <section className="list">
        {sorted.map((t) => {
          const item = byThread.get(t.id),
            fixed = pins.includes(t.id)
          return (
            <SwipeRow
              key={t.id}
              id={t.id}
              revealed={revealed}
              show={show}
              action={
                <button
                  onClick={() => {
                    void native('feedback')
                    pin(t.id)
                  }}
                >
                  {fixed ? <PinOff /> : <Pin />}
                  {fixed ? '고정 해제' : '고정'}
                </button>
              }
            >
              <button
                className="thread-row"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => open({ thread: t.id })}
              >
                <Avatar thread={t} />
                <span className="row-content">
                  <span className="line">
                    <strong>{botLabel(t)}</strong>
                    {fixed && <Pin className="pin" aria-label="고정" />}
                    {t.latest && <time>{shortTime(t.latest.created)}</time>}
                  </span>
                  <span className="summary">
                    {t.project && <span>{t.project} · </span>}
                    {t.latest?.title ||
                      t.latest?.prompt ||
                      botRole(t) ||
                      (t.kind === 'room' ? '단체방' : '새 대화')}
                  </span>
                  {t.paused ? <span className="phase">일시 정지</span> : item ? <State item={item} /> : null}
                </span>
                <ChevronRight className="chevron" />
              </button>
            </SwipeRow>
          )
        })}
      </section>
    </>
  )
}
