import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ReplyLink } from '../reply.tsx'
import type { ReactNode } from 'react'
import { RefreshCw, Search, ChevronRight } from 'lucide-react'
import { native, mobileAction, event, layout, type Connection } from './bridge.ts'
import { Pair, problem } from './connection.tsx'
import { TabBar, Feed, Chats, type Tab } from './home.tsx'
import { Loading } from './ui.tsx'
import { SettingsPage } from './settings.tsx'
import { Chat } from './thread.tsx'
import { bucket, routeFor } from './inbox.ts'
import { useSession, type Destination, type Draft, type Place } from './session.tsx'
import '../../shared/orbit-ui.css'
import './mobile.css'

function Workspace({ host, closed }: { host: Connection; closed: () => void }) {
  const [tab, setTab] = useState<Tab>('inbox')
  const [query, search] = useState('')
  const [pins, setPins] = useState<string[]>([])
  const [target, select] = useState<Destination>()
  const [limit, expand] = useState(40)
  const [pushError, notify] = useState('')
  const [failure, fail] = useState('')
  const [sheet, setSheet] = useState(false)
  const [drafts, updateDrafts] = useState<Record<string, Draft | undefined>>({})
  const places = useRef(new Map<string, Place>())
  const closing = useRef<Animation | null>(null)
  const content = useRef<HTMLDivElement>(null)
  const detail = useRef<HTMLDivElement>(null)
  const offsets = useRef({ inbox: 0, chats: 0, settings: 0 })
  const { state, detail: snapshot, live, error, refresh, online, revoked } = useSession(host, target, limit)
  const open = useCallback((dest: Destination) => {
    document.activeElement instanceof HTMLElement && document.activeElement.blur()
    closing.current?.cancel()
    select(dest)
    expand(dest.focus ? 40 : (places.current.get(dest.thread)?.limit ?? 40))
    fail('')
  }, [])
  const back = useCallback(() => {
    const el = detail.current
    const done = () => {
      select(undefined)
      expand(40)
      setSheet(false)
      fail('')
    }
    if (
      !el ||
      document.documentElement.classList.contains('less-motion') ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      done()
      return
    }
    if (closing.current?.playState === 'running') return
    el.querySelector('textarea')?.blur()
    const animation = el.animate([{ translate: getComputedStyle(el).translate }, { translate: '100% 0' }], {
      duration: 185,
      easing: 'cubic-bezier(.35,0,.4,1)',
      fill: 'forwards',
    })
    closing.current = animation
    animation.onfinish = done
  }, [])
  function change(next: Tab) {
    if (content.current) offsets.current[tab] = content.current.scrollTop
    setTab(next)
    if (tab === next) content.current?.scrollTo({ top: 0 })
    fail('')
  }
  useLayoutEffect(() => {
    if (content.current) content.current.scrollTop = offsets.current[tab]
  }, [tab])
  useEffect(() => {
    if (host.sample) return
    void native('pins', {}, host.id)
      .then((x) => setPins(x.ids))
      .catch(() => {})
    let gone = false
    async function follow() {
      const notice = await native('notice')
      const dest = routeFor(host.id, notice)
      if (!gone && dest) open(dest)
    }
    void follow()
    const remove = event('notice', follow)
    return () => {
      gone = true
      remove()
    }
  }, [host.id, open])
  const registered = useRef(false)
  useEffect(() => {
    if (!state?.pushReady || registered.current) return
    registered.current = true
    if (!state.push) return
    void native('push', { enabled: true, ask: false, completed: state.completed }, host.id).catch((e) =>
      notify(problem(e)),
    )
  }, [state?.pushReady, state?.push, state?.completed, host.id])
  useEffect(() => {
    void native('route', { canPop: !!target && !sheet && !revoked })
    return event<{ x: number; done: boolean; pop: boolean }>('edge', (e) => {
      const el = detail.current
      if (!el || sheet || document.querySelector('dialog[open]')) return
      el.classList.toggle('dragging', !e.done)
      el.style.translate = e.done && !e.pop ? '' : e.x + 'px 0'
      if (e.pop) back()
    })
  }, [target, sheet, back, revoked])
  function pin(id: string) {
    const ids = pins.includes(id) ? pins.filter((k) => k !== id) : [id, ...pins]
    if (host.sample) return setPins(ids)
    void native('pins', { ids }, host.id)
      .then((result) => setPins(result.ids))
      .catch((e) => fail(problem(e)))
  }
  function read(id: string) {
    if (online)
      void mobileAction(host, { type: 'run.read', id })
        .then(refresh)
        .catch((e) => fail(problem(e)))
  }
  if (revoked)
    return (
      <main className="screen quiet">
        <h2>연결이 해제되었거나 만료되었습니다.</h2>
        <button
          className="primary"
          onClick={() =>
            void native('forget', {}, host.id)
              .then(closed)
              .catch((e) => fail(problem(e)))
          }
        >
          다시 연결
        </button>
        {failure && <p role="alert">{failure}</p>}
      </main>
    )
  const thread = snapshot?.threads.find((t) => t.id === target?.thread)
  const reconnect = error && (
    <button className="reconnect" onClick={refresh}>
      <RefreshCw />
      {error} <b>재시도</b>
    </button>
  )
  return (
    <>
      <main className="screen home" inert={!!target} aria-hidden={!!target}>
        <header className="home-title">
          <div>
            <button className="identity" disabled={tab === 'settings'} onClick={() => change('settings')}>
              <i data-online={online} />
              {state?.machine ?? host.machine}
              {tab !== 'settings' && <ChevronRight />}
            </button>
            <h1>{tab === 'inbox' ? '받은함' : tab === 'chats' ? '대화' : '설정'}</h1>
          </div>
          {tab === 'inbox' && (
            <button
              className="tap soft"
              aria-label="대화 검색"
              onClick={() => {
                change('chats')
                requestAnimationFrame(() =>
                  document.querySelector<HTMLInputElement>('.search input')?.focus(),
                )
              }}
            >
              <Search />
            </button>
          )}
        </header>
        {reconnect}
        {failure && (
          <p className="error" role="alert">
            {failure}
          </p>
        )}
        <div className="content" ref={content}>
          <div className="page" key={tab}>
            {tab === 'settings' ? (
              <SettingsPage
                {...{ host, state, online, refresh, closed, pushError }}
                clearPush={() => notify('')}
              />
            ) : !state ? (
              !error && <Loading />
            ) : tab === 'inbox' ? (
              <Feed {...{ state, open, read, pins }} all={() => change('chats')} />
            ) : (
              <Chats {...{ state, open, pins, pin, query, search }} />
            )}
          </div>
        </div>
        <TabBar tab={tab} select={change} count={state?.alerts.filter((a) => bucket(a) < 3).length ?? 0} />
      </main>
      {target && (
        <div className="detail screen" key={target.thread} ref={detail}>
          {reconnect}
          {failure && (
            <p className="error" role="alert">
              {failure}
            </p>
          )}
          {thread && snapshot ? (
            <Chat
              key={thread.id}
              {...{
                host,
                thread,
                state: snapshot,
                live,
                back,
                online,
                refresh,
                read,
                pin,
                pins,
                open,
                setSheet,
                limit,
                expand,
              }}
              places={places.current}
              draft={drafts[thread.id]}
              save={(next, request) =>
                updateDrafts((old) =>
                  request && old[thread.id]?.request !== request ? old : { ...old, [thread.id]: next },
                )
              }
              focus={target.focus}
            />
          ) : (
            <div className="quiet">
              {snapshot ? <p>대화를 찾을 수 없습니다.</p> : !error && <Loading />}
              <button className="secondary" onClick={back}>
                뒤로
              </button>
            </div>
          )}
        </div>
      )}
    </>
  )
}
function App() {
  const [host, set] = useState<Connection>()
  const [ready, show] = useState(false)
  const [error, fail] = useState('')
  function boot() {
    fail('')
    void native('boot')
      .then((x) => {
        layout(x.layout)
        set(x.connection)
        show(true)
      })
      .catch((e) => fail(problem(e)))
  }
  useEffect(boot, [])
  if (!ready)
    return error ? (
      <main className="quiet screen">
        <p>{error}</p>
        <button className="primary" onClick={boot}>
          재시도
        </button>
      </main>
    ) : (
      <Loading />
    )
  return host ? (
    <Workspace key={host.id} host={host} closed={() => set(undefined)} />
  ) : (
    <Pair connected={set} />
  )
}
// WKNavigationDelegate opens tapped HTTPS links outside the trusted bundle.
function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  try {
    const url = new URL(href)
    if (url.protocol === 'https:' && !url.username && !url.password)
      return (
        <a href={url.href} rel="noreferrer noopener">
          {children}
        </a>
      )
  } catch {
    /* malformed or relative URL */
  }
  return <>{children}</>
}
createRoot(document.querySelector('#root')!).render(
  <ReplyLink.Provider value={ExternalLink}>
    <App />
  </ReplyLink.Provider>,
)
