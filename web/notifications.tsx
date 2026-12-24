import { useEffect, useRef, useState } from 'react'
import { Bell, X } from 'lucide-react'
import { alertFor, alertId, duringQuietHours } from '../shared/alerts.ts'
import type { AlertRun as Run, Thread } from '../shared/model.ts'
import { useOrbit } from './ui.tsx'
import { mac } from './device.tsx'
import { eventNames, currentDevice, useDevice, focusRun, type AlertKind } from './preferences.ts'

type Notice = { title: string; body: string; thread?: string; run?: string; approval?: boolean }
export async function requestNotifications() {
  if (mac) return !!(await mac.postMessage('request-notifications'))
  return 'Notification' in window && (await Notification.requestPermission()) === 'granted'
}
export async function deliver(n: Notice, click: () => void) {
  const sound = currentDevice().sound
  if (mac) return !!(await mac.postMessage({ notify: { ...n, sound } }))
  if (!('Notification' in window) || Notification.permission !== 'granted') return false
  const popup = new Notification(n.title, { body: n.body, tag: n.run, silent: !sound })
  popup.onclick = () => {
    window.focus()
    click()
    popup.close()
  }
  return true
}
function blocked(kind: AlertKind, t?: Thread) {
  const prefs = currentDevice(),
    now = new Date(),
    clock = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0')
  return (
    !prefs.alerts ||
    prefs.events[kind] === false ||
    (prefs.quiet && duringQuietHours(clock, prefs.quietFrom, prefs.quietTo)) ||
    (t &&
      (prefs.muted['thread:' + t.id] ||
        (t.project &&
          (prefs.muted['project:' + t.project] ||
            (prefs.muteHidden && prefs.hidden['project:' + t.project])))))
  )
}
export function Notifications({ connected }: { connected: boolean }) {
  const { state, page, current, edit, go } = useOrbit()
  const d = useDevice()
  const [notice, set] = useState<Notice>()
  const before = useRef<Set<string> | null>(null)
  const live = useRef(connected)
  const background =
    mac && state.release && state.mode === 'pi' && location.port === '47821'
      ? d.alerts && d.backgroundAlerts
        ? JSON.stringify({
            sound: d.sound,
            quiet: d.quiet,
            quietFrom: d.quietFrom,
            quietTo: d.quietTo,
            events: d.events,
            muted: {
              ...d.muted,
              ...(d.muteHidden
                ? Object.fromEntries(
                    Object.entries(d.hidden).filter(([key, hidden]) => key.startsWith('project:') && hidden),
                  )
                : {}),
            },
          })
        : ''
      : null
  useEffect(() => {
    if (!mac || background === null) return
    void mac
      .postMessage({ backgroundAlerts: background })
      .then((ok) => {
        if (!ok) throw Error()
      })
      .catch(() => {
        window.dispatchEvent(
          new CustomEvent('orbit-warning', {
            detail: 'Mac 백그라운드 알림 설정을 저장하지 못했습니다. 앱 버전을 확인하세요.',
          }),
        )
      })
  }, [background])
  const count = state.runs.filter((r) => r.unread || r.phase === 'approval').length
  useEffect(() => {
    if (mac) void mac.postMessage({ badge: d.badge ? count : 0 }).catch(() => {})
    else if ('setAppBadge' in navigator)
      void (d.badge && count ? navigator.setAppBadge(count) : navigator.clearAppBadge()).catch(() => {})
  }, [count, d.badge])
  function open(n: Notice) {
    set(undefined)
    if (n.run && n.approval) edit({ kind: 'run', id: n.run })
    else if (n.thread && n.run) {
      edit(null)
      focusRun(n.thread, n.run)
    } else go('inbox')
  }
  const currentOpen = useRef(open)
  currentOpen.current = open
  function emit(kind: AlertKind, run?: Run) {
    const owner = state.threads.find((t) => t.id === run?.thread)
    if (blocked(kind, owner)) return
    if (
      run &&
      d.focusMute &&
      page === 'thread' &&
      current === run.thread &&
      document.hasFocus() &&
      document.visibilityState === 'visible'
    )
      return
    const n: Notice = {
      title: eventNames[kind],
      body:
        d.preview && run
          ? [owner?.name, run.title || run.prompt.slice(0, 100)].filter(Boolean).join(' · ')
          : 'Orbit',
      thread: run?.thread,
      run: run?.id,
      approval: kind === 'approval',
    }
    const send = async () => {
      if (run) {
        try {
          const ids: string[] = JSON.parse(localStorage.getItem('orbit.delivered') || '[]')
          if (ids.includes(alertId(run))) return
          localStorage.setItem('orbit.delivered', JSON.stringify([...ids.slice(-199), alertId(run)]))
        } catch {
          /* browser storage unavailable */
        }
      }
      try {
        if (await deliver(n, () => currentOpen.current(n))) return
      } catch {
        /* show in app */
      }
      set(n)
    }
    if (navigator.locks) void navigator.locks.request('orbit-notices', send)
    else void send()
  }
  useEffect(() => {
    if (!connected && live.current) emit('offline')
    live.current = connected
  }, [connected])
  useEffect(() => {
    const previous = before.current
    const feed = [
      ...(state.completed ?? []),
      ...state.runs.filter((r) => r.phase === 'approval' || (r.phase === 'queued' && r.resume_at)),
    ]
    before.current = new Set(feed.map(alertId))
    if (!previous) return
    for (const r of feed.toReversed()) {
      const kind = alertFor(r)
      if (kind && !previous.has(alertId(r))) emit(kind, r)
    }
  }, [state.runs, state.completed])
  useEffect(() => {
    if (!d.alerts || d.events.storage === false) return
    let fired = false,
      alive = true
    const check = async () => {
      try {
        const r = await fetch('/api/storage/health', { headers: { 'X-Orbit-Client': '1' } })
        if (!r.ok) return
        const data = await r.json()
        const low = data.free < 1024 ** 3 || !!data.error
        if (alive && low && !fired && !blocked('storage')) emit('storage')
        fired = low
      } catch {
        /* separate connection alert */
      }
    }
    void check()
    const id = setInterval(check, 900000)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [d.alerts, d.events.storage])
  useEffect(() => {
    function select(e: Event) {
      const id = (e as CustomEvent<string>).detail
      if (state.runs.some((r) => r.id === id)) edit({ kind: 'run', id })
      else go('inbox')
    }
    window.addEventListener('orbit-approval', select)
    return () => window.removeEventListener('orbit-approval', select)
  }, [state.runs])
  if (!notice) return null
  return (
    <div className="orbit-notification-toast" role="status">
      <button className="plain" onClick={() => open(notice)}>
        <Bell />
        {notice.title}
      </button>
      <button className="icon" aria-label="알림 닫기" onClick={() => set(undefined)}>
        <X />
      </button>
    </div>
  )
}
