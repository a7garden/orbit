import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { ArrowUpCircle } from 'lucide-react'
import { useDevice } from './preferences.ts'
import { hasDrafts, subscribeDrafts } from '../plugins/threads/chat.tsx'
import { mac } from './device.tsx'
import { useOrbit } from './ui.tsx'

const build = document.querySelector<HTMLMetaElement>('meta[name="orbit-revision"]')?.content

export type ClientUpdateInfo = {
  build?: string
  native: string | null | undefined
  target?: string
  version?: string
  pending: boolean
  deferred: boolean
  editing: boolean
  draft: boolean
  locked: boolean
  failed: boolean
  applyNow: () => void
}

const UpdateContext = createContext<ClientUpdateInfo | null>(null)

export function useClientUpdate() {
  return useContext(UpdateContext)
}

// A web client can still be using the previous JS after the host restarts.
// Keep drafts in this window, not localStorage or the server.
export function UpdateManager({ children }: { children: ReactNode }) {
  const { state, page, sheet, busy } = useOrbit()
  const draft = useSyncExternalStore(subscribeDrafts, hasDrafts)
  const [native, setNative] = useState<string | null | undefined>(mac ? undefined : null)
  const [retry, again] = useState(0)
  const [failed, fail] = useState(false)
  const [locked, lock] = useState(false)
  const { deferReload } = useDevice()
  const [accepted, accept] = useState<string>()
  const target = state.release?.revision
  const version = state.release?.version
  const deferred = deferReload && accepted !== target
  const pending =
    !!target && native !== undefined && ((!!build && build !== target) || (!!native && native !== target))
  const editing = !!sheet || busy || draft || page === 'settings' || page === 'setup'

  async function runApply() {
    if (!target || locked || sheet || busy || hasDrafts()) return
    if (!mac || !native || native === target) {
      location.reload()
      return
    }
    const root = document.querySelector<HTMLElement>('.app')
    if (root) root.inert = true
    lock(true)
    fail(false)
    try {
      if ((await mac.postMessage('apply-update')) === true) return
    } catch {}
    if (root) root.inert = false
    lock(false)
    fail(true)
  }

  useEffect(() => {
    if (!mac) return
    void mac.postMessage('revision').then(
      (value) => setNative(typeof value === 'string' ? value : null),
      () => setNative(null),
    )
    const wake = () => {
      fail(false)
      again((n) => n + 1)
    }
    window.addEventListener('orbit-active', wake)
    return () => window.removeEventListener('orbit-active', wake)
  }, [])

  useEffect(() => {
    if (!pending || editing || locked || failed || deferred) return
    const timer = window.setTimeout(() => {
      if (hasDrafts()) return
      if (document.querySelector('dialog[open],.xterm,.retained-panel:not([hidden])')) {
        again((n) => n + 1)
        return
      }
      void runApply()
    }, 1200)
    return () => clearTimeout(timer)
  }, [pending, editing, native, target, retry, locked, failed, deferred])

  function applyNow() {
    if (!target) return
    accept(target)
    if (!draft && !busy && !sheet) void runApply()
  }

  return (
    <UpdateContext.Provider
      value={{
        build,
        native,
        target,
        version,
        pending,
        deferred,
        editing,
        draft,
        locked,
        failed,
        applyNow,
      }}
    >
      {children}
    </UpdateContext.Provider>
  )
}

export function UpdateNotice() {
  const { sheet } = useOrbit()
  const info = useClientUpdate()
  if (!info?.pending || sheet) return null
  const { deferred, locked, editing, draft, failed, applyNow, version } = info
  return (
    <div className="update-notice" role="status">
      <ArrowUpCircle />
      {deferred ? (
        <>
          <span>
            새 버전{version ? ` (${version})` : ''}이 준비되었습니다. 원할 때 다시 열어 적용할 수 있습니다.
          </span>
          <button onClick={applyNow}>{draft ? '편집 후 적용' : '지금 적용'}</button>
        </>
      ) : locked ? (
        <span>새 버전으로 다시 여는 중…</span>
      ) : editing ? (
        <span>
          {draft
            ? '업데이트 준비됨 · 작성 중인 메시지를 보내거나 비우면 적용됩니다.'
            : '업데이트 준비됨 · 편집을 마치고 대화로 돌아가면 적용됩니다.'}
        </span>
      ) : failed ? (
        <span>업데이트 준비됨 · 앱을 다시 열어 적용하세요.</span>
      ) : (
        <span>새 버전으로 업데이트합니다…</span>
      )}
    </div>
  )
}

export function SidebarUpdatePill() {
  const { go } = useOrbit()
  const info = useClientUpdate()
  if (!info?.pending) return null
  return (
    <div className="sidebar-update-pill" role="status">
      <button
        type="button"
        className="plain sidebar-update-info"
        onClick={() => go('settings', 'general')}
        title="업데이트 상태 보기"
      >
        <ArrowUpCircle />
        <span className="truncate">
          {info.locked
            ? '다시 여는 중…'
            : info.failed
              ? '앱을 다시 열어 적용'
              : `새 버전${info.version ? ' ' + info.version : ''} 준비됨`}
        </span>
      </button>
      {!info.locked && !info.failed && !info.draft && (
        <button type="button" className="sidebar-update-act" onClick={info.applyNow}>
          적용
        </button>
      )}
    </div>
  )
}
