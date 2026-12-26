import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useDevice } from './preferences.ts'
import { retryDraftWrites, subscribeDrafts } from '../plugins/threads/chat.tsx'
import { flushDrafts } from '../plugins/threads/draft-store.ts'
import { mac } from './device.tsx'
import { useOrbit } from './ui.tsx'
import { dismissToast, toast } from './toasts.tsx'

const build = document.querySelector<HTMLMetaElement>('meta[name="orbit-revision"]')?.content
export type ClientUpdateInfo = {
  build?: string
  native: string | null | undefined
  target?: string
  version?: string
  pending: boolean
  deferred: boolean
  editing: boolean
  locked: boolean
  failed: boolean
  saveFailed: boolean
  applyNow: () => void
}
const UpdateContext = createContext<ClientUpdateInfo | null>(null)
export function useClientUpdate() {
  return useContext(UpdateContext)
}

export function UpdateManager({ children }: { children: ReactNode }) {
  const { state, page, sheet, busy, go } = useOrbit()
  const [native, setNative] = useState<string | null | undefined>(mac ? undefined : null)
  const [retry, again] = useState(0)
  const [failed, fail] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const [locked, lock] = useState(false)
  const applying = useRef(false)
  const composing = useRef(false)
  const { deferReload: deferred } = useDevice()
  const target = state.release?.revision
  const version = state.release?.version
  const pending =
    !!target && native !== undefined && ((!!build && build !== target) || (!!native && native !== target))
  const editing = !!sheet || busy || page === 'settings' || page === 'setup'
  const settings = useRef(go)
  settings.current = go

  async function runApply() {
    if (!pending || applying.current || composing.current || sheet || busy) return
    applying.current = true
    const root = document.querySelector<HTMLElement>('.app')
    if (root) root.inert = true
    lock(true)
    fail(false)
    dismissToast('update')
    if (saveFailed) retryDraftWrites()
    if (!(await flushDrafts())) {
      setSaveFailed(true)
    } else {
      setSaveFailed(false)
      if (!mac || !native || native === target) {
        location.reload()
        return
      }
      try {
        if ((await mac.postMessage('apply-update')) === true) return
      } catch {}
      fail(true)
    }
    if (root) root.inert = false
    applying.current = false
    lock(false)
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
    if (!pending || locked || (!failed && !saveFailed && !deferred)) return
    toast({
      id: 'update',
      kind: failed || saveFailed ? 'warning' : 'update',
      title: saveFailed
        ? '초안을 저장하지 못해 업데이트를 미뤘습니다.'
        : failed
          ? '앱을 다시 열어 적용'
          : '새 버전 준비됨',
      action: { label: '업데이트 상태 보기', run: () => settings.current('settings', 'general') },
    })
    return () => dismissToast('update')
  }, [pending, locked, failed, saveFailed, deferred, target])

  useEffect(() => {
    const start = () => {
      composing.current = true
    }
    const end = () => {
      composing.current = false
      again((n) => n + 1)
    }
    document.addEventListener('compositionstart', start, true)
    document.addEventListener('compositionend', end, true)
    return () => {
      document.removeEventListener('compositionstart', start, true)
      document.removeEventListener('compositionend', end, true)
    }
  }, [])

  useEffect(() => {
    if (!pending || editing || locked || failed || deferred) return
    // Wait for a pause in typing, not for the composer to become empty.
    let timer: number
    const schedule = () => {
      clearTimeout(timer)
      if (composing.current) return
      timer = window.setTimeout(() => {
        if (document.querySelector('dialog[open],.xterm,.retained-panel:not([hidden])')) {
          schedule()
          return
        }
        void runApply()
      }, 1200)
    }
    const off = subscribeDrafts(schedule)
    if (!saveFailed) schedule()
    return () => {
      clearTimeout(timer)
      off()
    }
  }, [pending, editing, native, target, retry, locked, failed, deferred, saveFailed])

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
        locked,
        failed,
        saveFailed,
        applyNow: runApply,
      }}
    >
      {children}
    </UpdateContext.Provider>
  )
}
