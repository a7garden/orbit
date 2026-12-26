import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, ChevronLeft, Laptop, ScanLine, ShieldCheck, LoaderCircle } from 'lucide-react'
import { native, type Connection } from './bridge.ts'

import { sampleConnection } from './sample.ts'
export function PrivacyLink() {
  return (
    <a className="mobile-privacy" href="https://github.com/a7garden/orbit/blob/main/docs/mobile-privacy.md">
      개인정보 처리방침
    </a>
  )
}

export function problem(error: unknown) {
  switch (error instanceof Error ? error.message : '') {
    case 'camera':
      return '카메라를 사용할 수 없습니다. 주소와 코드를 직접 입력하세요.'
    case 'address':
      return '호스트에 표시된 Tailscale HTTPS 주소를 입력하세요.'
    case 'invalid':
    case 'input':
      return '코드를 확인하세요. 만료됐다면 호스트에서 새로 만드세요.'
    case 'revoked':
      return '연결이 해제되었거나 만료되었습니다.'
    case 'route':
      return 'Tailscale 계정과 호스트의 접속 설정을 확인하세요.'
    case 'storage':
      return '기기 잠금을 해제한 뒤 다시 시도하세요.'
    case 'permission':
      return 'iOS 설정에서 Orbit 알림을 허용하세요.'
    case 'provider':
      return '앱 서명과 호스트의 APNs 설정을 확인하세요.'
    case 'delivery':
      return '푸시를 접수하지 못했습니다. 잠시 후 다시 시도하세요.'
    case 'offline':
      return '호스트와 Tailscale이 실행 중인지 확인하세요.'
    case 'changed':
      return '요청이나 권한이 바뀌었습니다. 최신 내용을 확인하세요.'
    case 'host':
      return '이 요청은 호스트에서 확인하세요.'
    default:
      return '처리 결과를 확인하지 못했습니다. 연결 상태를 확인하세요.'
  }
}
export function Pair({ connected }: { connected: (connection: Connection) => void }) {
  const [mode, change] = useState<'home' | 'manual' | 'scan'>('home')
  const [address, setAddress] = useState('')
  const [code, setCode] = useState('')
  const [error, fail] = useState('')
  const [busy, work] = useState(false)
  const reset = () => {
    change('home')
    setCode('')
    fail('')
  }
  useEffect(() => {
    void native('route', { canPop: mode !== 'home' && !busy })
    const back = (e: Event) => {
      if ((e as CustomEvent).detail.pop && !busy) reset()
    }
    window.addEventListener('orbit:edge', back)
    return () => window.removeEventListener('orbit:edge', back)
  }, [mode, busy])
  async function scan() {
    work(true)
    fail('')
    try {
      const data = await native('scan')
      setAddress(data.address)
      setCode(data.code)
      change('scan')
    } catch (e) {
      if ((e as Error).message !== 'cancelled') {
        change('manual')
        fail(problem(e))
      }
    } finally {
      work(false)
    }
  }
  async function pair(e: FormEvent) {
    e.preventDefault()
    if (busy || code.length !== 8 || !address.trim()) return
    work(true)
    fail('')
    try {
      connected(await native('pair', { address: address.trim(), code }))
    } catch (e) {
      fail(problem(e))
      work(false)
    }
  }
  return (
    <main className="pair screen" data-mode={mode}>
      {mode !== 'home' && (
        <button className="tap back" disabled={busy} onClick={reset} aria-label="뒤로">
          <ChevronLeft />
        </button>
      )}
      <form onSubmit={pair}>
        <section>
          {mode === 'home' ? (
            <>
              <img src="axis.png" alt="Orbit" width="76" height="76" />
              <h1>호스트 연결</h1>
              <p>컴퓨터에서 진행 중인 작업을 확인하고 여기서 바로 답하세요.</p>
              <ol>
                <li>두 기기에서 Tailscale을 켜세요.</li>
                <li>컴퓨터의 Orbit에서 설정 → 연결 및 기기를 여세요.</li>
                <li>연결 코드 만들기를 누르세요.</li>
              </ol>
            </>
          ) : mode === 'manual' ? (
            <>
              <h1>직접 연결</h1>
              <p>컴퓨터의 Orbit에 표시된 주소와 8자리 코드를 입력하세요.</p>
              <label>
                호스트 주소
                <input
                  type="text"
                  inputMode="url"
                  autoCorrect="off"
                  spellCheck={false}
                  autoCapitalize="none"
                  enterKeyHint="next"
                  placeholder="https://mac.tailnet.ts.net:8447"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </label>
              <label>
                연결 코드
                <input
                  type="text"
                  className="digits"
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  enterKeyHint="done"
                  placeholder="00000000"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
                />
              </label>
            </>
          ) : (
            <>
              <Laptop size={46} />
              <h1>이 호스트에 연결할까요?</h1>
              <strong className="host-address">{address}</strong>
              <p>컴퓨터에 표시된 주소와 일치하는지 확인하세요.</p>
            </>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </section>
        <footer>
          {mode === 'home' ? (
            <>
              <button className="primary full" type="button" disabled={busy} onClick={scan}>
                <ScanLine />
                QR 코드 스캔
              </button>
              <button className="plain full" type="button" disabled={busy} onClick={() => change('manual')}>
                주소와 코드 직접 입력
              </button>
              <div className="pair-extras">
                <button type="button" disabled={busy} onClick={() => connected(sampleConnection())}>
                  연결 없이 둘러보기
                </button>
                <PrivacyLink />
              </div>
            </>
          ) : (
            <>
              <button
                className="primary full"
                disabled={busy || !address.trim() || code.length !== 8}
                type="submit"
              >
                {busy ? (
                  <>
                    <LoaderCircle className="spin" />
                    연결 중…
                  </>
                ) : (
                  <>
                    연결하기
                    <ArrowRight />
                  </>
                )}
              </button>
              <small>
                <ShieldCheck />
                연결 정보는 이 기기의 키체인에 저장됩니다.
              </small>
            </>
          )}
        </footer>
      </form>
    </main>
  )
}
