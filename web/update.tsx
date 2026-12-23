import { useEffect, useState, useSyncExternalStore } from 'react'
import { useDevice } from './preferences.ts'
import { hasDrafts, subscribeDrafts } from '../plugins/threads/chat.tsx'
import { mac } from './device.tsx'
import { useOrbit } from './ui.tsx'
const build = document.querySelector<HTMLMetaElement>('meta[name="orbit-revision"]')?.content

// A web client can still be using the previous JS after the host restarts.
// Keep drafts in this window, not localStorage or the server.
export function UpdateNotice() {
  const { state, page, sheet, busy } = useOrbit()
  const draft = useSyncExternalStore(subscribeDrafts, hasDrafts)
  const [native, setNative] = useState<string | null | undefined>(mac ? undefined : null)
  const [retry, again] = useState(0)
  const [failed, fail] = useState(false)
  const [locked, lock] = useState(false)
  const { deferReload } = useDevice()
  const [accepted, accept] = useState<string>()
  const target = state.release?.revision
  const deferred = deferReload && accepted !== target
  const pending =
    !!target && native !== undefined && ((!!build && build !== target) || (!!native && native !== target))
  const editing = !!sheet || busy || draft || page === 'settings' || page === 'setup'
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
    const timer = window.setTimeout(async () => {
      if (hasDrafts()) return
      if (document.querySelector('dialog[open],.xterm,.retained-panel')) {
        again((n) => n + 1)
        return
      }
      if (!mac || !native || native === target) {
        location.reload()
        return
      }
      const root = document.querySelector<HTMLElement>('.app')
      if (root) root.inert = true
      lock(true)
      try {
        if ((await mac.postMessage('apply-update')) === true) return
      } catch {}
      if (root) root.inert = false
      lock(false)
      fail(true)
    }, 1200)
    return () => clearTimeout(timer)
  }, [pending, editing, native, target, retry, locked, failed, deferred])
  if (!pending || sheet) return null
  return (
    <div className="update-notice" role="status">
      {deferred ? (
        <>
          <span>새 버전이 준비되었습니다. 이 창을 다시 열면 적용됩니다. </span>
          <button onClick={() => accept(target)}>편집이 끝나면 적용</button>
        </>
      ) : locked ? (
        '새 버전으로 다시 여는 중…'
      ) : editing ? (
        draft ? (
          '업데이트 준비됨 · 작성 중인 메시지를 보내거나 비우면 적용됩니다.'
        ) : (
          '업데이트 준비됨 · 편집을 마치고 대화로 돌아가면 적용됩니다.'
        )
      ) : failed ? (
        '업데이트 준비됨 · 앱을 다시 열어 적용하세요.'
      ) : (
        '새 버전으로 업데이트합니다.'
      )}
    </div>
  )
}
