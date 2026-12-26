import { useState } from 'react'
import { Laptop, Bell, ChevronRight, BellRing, Check, ShieldCheck, Unlink } from 'lucide-react'
import { locale } from '../locale.ts'
import { native, type Connection, type Snapshot } from './bridge.ts'
import { problem, PrivacyLink } from './connection.tsx'
import { Sheet } from './ui.tsx'

export function SettingsPage({
  host,
  state,
  online,
  refresh,
  closed,
  pushError,
  clearPush,
}: {
  host: Connection
  state?: Snapshot
  online: boolean
  refresh: () => void
  closed: () => void
  pushError: string
  clearPush: () => void
}) {
  const [confirm, ask] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, note] = useState('')
  const [error, fail] = useState('')
  async function update(action: 'test' | 'disconnect' | 'push', enabled = false, completed = true) {
    if (busy) return
    setBusy(true)
    fail('')
    note('')
    try {
      await native(action, action === 'push' ? { enabled, completed, ask: true } : {}, host.id)
      if (action === 'disconnect') {
        closed()
        return
      }
      if (action === 'test') note('Apple이 테스트 알림을 접수했습니다.')
      if (action === 'push') clearPush()
      refresh()
    } catch (e) {
      fail(problem(e))
    } finally {
      setBusy(false)
    }
  }
  if (host.sample)
    return (
      <div className="preferences">
        <section>
          <h2>체험 모드</h2>
          <p>예시 대화로 기능을 살펴보세요. 입력과 승인은 이 기기에서만 처리되며 체험을 끝내면 사라집니다.</p>
          <button className="primary full" onClick={closed}>
            체험 끝내기
          </button>
        </section>
        <PrivacyLink />
      </div>
    )
  return (
    <div className="preferences">
      <section>
        <h2>호스트</h2>
        <div className="group">
          <div className="option">
            <Laptop />
            <span>
              <strong>{state?.machine ?? host.machine}</strong>
              <small>{host.address}</small>
            </span>
          </div>
          <div className="option">
            <ShieldCheck />
            <span>연결 만료일</span>
            <time>{new Date(host.expires).toLocaleDateString(locale)}</time>
          </div>
        </div>
      </section>
      <section>
        <h2>푸시 알림</h2>
        <div className="group">
          <button
            className="option"
            role="switch"
            aria-checked={!!state?.push}
            disabled={!online || busy || (!state?.pushReady && !state?.push)}
            onClick={() => void update('push', !state?.push)}
          >
            <Bell />
            <span>알림 받기</span>
            <i />
          </button>
          {state?.push && (
            <>
              <button
                className="option"
                role="switch"
                aria-checked={state.completed}
                disabled={!online || busy || !state.pushReady}
                onClick={() => void update('push', true, !state.completed)}
              >
                <Check />
                <span>작업 완료</span>
                <i />
              </button>
              <button
                className="option"
                disabled={!online || busy || !state.pushReady}
                onClick={() => void update('test')}
              >
                <BellRing />
                <span>테스트 알림 보내기</span>
                <ChevronRight />
              </button>
            </>
          )}
        </div>
        <p>
          {state && !state.pushReady
            ? '푸시 알림을 받으려면 호스트에 APNs 설정이 필요합니다.'
            : '승인과 답변 요청, 실행 오류를 알려 줍니다. 대화 내용은 알림에 포함하지 않습니다.'}
        </p>
        {message && <p role="status">{message}</p>}
        {!confirm && (error || pushError) && (
          <p role="alert" className="error">
            {error || pushError}
          </p>
        )}
      </section>
      <section>
        <button
          className="option danger"
          disabled={busy}
          onClick={() => {
            fail('')
            ask(true)
          }}
        >
          <Unlink />
          <span>연결 해제</span>
        </button>
      </section>
      <PrivacyLink />
      {confirm && (
        <Sheet title="연결 해제" close={() => ask(false)} locked={busy}>
          <p>{host.machine}</p>
          <p>이 기기에서 대화와 알림을 받지 않습니다. 실행 중인 작업은 계속됩니다.</p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button
            className="primary warn full"
            disabled={busy || !online}
            onClick={() => void update('disconnect')}
          >
            연결 해제
          </button>
          {!online && (
            <>
              <p>오프라인에서는 이 기기의 정보만 지울 수 있습니다. 호스트에서도 연결을 해제하세요.</p>
              <button
                className="secondary full"
                disabled={busy}
                onClick={() =>
                  void native('forget', {}, host.id)
                    .then(closed)
                    .catch((e) => fail(problem(e)))
                }
              >
                이 기기에서만 삭제
              </button>
            </>
          )}
        </Sheet>
      )}
    </div>
  )
}
