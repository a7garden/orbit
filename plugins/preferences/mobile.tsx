import { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { QrCode, RefreshCw, Smartphone } from 'lucide-react'
import { askConfirm } from '../../web/confirm.ts'
import { Group, Row } from './controls.tsx'
import './mobile.css'

type DeviceList = {
  address?: string
  push: boolean
  invitationExpiry?: number
  devices: { id: string; name: string; created: number; expires: number; push: boolean }[]
}
type Invitation = { address: string; code: string; expires: number }

async function admin<T>(method: string, input: object = {}): Promise<T> {
  const response = await fetch('/api/mobile/admin/' + method, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Orbit-Client': '1' },
    body: JSON.stringify(input),
    cache: 'no-store',
    redirect: 'error',
  })
  if (!response.ok) throw Error()
  return response.json()
}
export function MobileDevicesCard() {
  const [info, setInfo] = useState<DeviceList>()
  const [link, show] = useState<Invitation>()
  const [busy, setBusy] = useState(false)
  const [failed, fail] = useState(false)
  async function run(action: string, id?: string) {
    setBusy(true)
    fail(false)
    try {
      if (action === 'invite') show(await admin<Invitation>('invite'))
      else {
        if (action !== 'list') await admin(action, { id })
        const next = await admin<DeviceList>('list')
        setInfo(next)
        if (action === 'cancel' || next.invitationExpiry !== link?.expires) show(undefined)
      }
    } catch {
      fail(true)
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    if (location.hostname === '127.0.0.1') void run('list')
  }, [])
  useEffect(() => {
    if (!link) return
    const timer = setTimeout(() => show(undefined), Math.max(0, link.expires - Date.now()))
    // Only refresh an open QR. Stop as soon as it is consumed, replaced,
    // invalidated by attempts or expired, without reissuing a code.
    let disposed = false
    let next: number | undefined
    async function check() {
      try {
        const current = await admin<DeviceList>('list')
        if (disposed) return
        setInfo(current)
        if (current.invitationExpiry !== link?.expires) {
          show(undefined)
          return
        }
      } catch {
        /* keep the manual refresh and cancellation available */
      }
      if (!disposed) next = window.setTimeout(check, 2500)
    }
    if (!busy) next = window.setTimeout(check, 2500)
    return () => {
      disposed = true
      clearTimeout(next)
      clearTimeout(timer)
    }
  }, [link, busy])
  // Never offer issuance on a remote web session.
  if (location.hostname !== '127.0.0.1') return null
  return (
    <Group
      title="모바일 앱"
      description="연결한 기기에서 대화를 읽고, 메시지를 보내거나 실행을 승인할 수 있습니다."
      action={
        <button className="icon" aria-label="새로고침" disabled={busy} onClick={() => void run('list')}>
          <RefreshCw />
        </button>
      }
    >
      {failed && (
        <p className="mobile-pair-note" role="alert">
          기기 정보를 갱신하지 못했습니다. 호스트에서 다시 시도하세요.
        </p>
      )}
      {info &&
        (info.address ? (
          <Row title="iPhone 또는 iPad 연결" hint={info.address}>
            <button
              disabled={busy || (!link && info.devices.length >= 16)}
              onClick={() => void run(link ? 'cancel' : 'invite')}
            >
              {!link && <QrCode />}
              {link ? '코드 폐기' : '연결 코드 만들기'}
            </button>
          </Row>
        ) : (
          <p className="mobile-pair-note">호스트에서 Tailscale HTTPS를 설정한 뒤 기기를 연결하세요.</p>
        ))}
      {link && (
        <div className="mobile-pair-box">
          <QRCodeSVG
            value={JSON.stringify({ orbit: 1, address: link.address, code: link.code })}
            size={144}
            marginSize={4}
            level="M"
            aria-label="모바일 앱 연결 QR 코드"
          />
          <div>
            <p>Orbit 앱에서 QR 코드를 스캔하거나 주소와 코드를 입력하세요.</p>
            <strong>
              {link.code.slice(0, 4)} {link.code.slice(4)}
            </strong>
            <p>5분 동안 한 번만 사용할 수 있습니다. 다른 사람과 공유하지 마세요.</p>
          </div>
        </div>
      )}
      {info?.devices.map((d) => (
        <Row
          key={d.id}
          title={
            <>
              <Smartphone size={14} /> {d.name} · {new Date(d.created).toLocaleString()}
            </>
          }
          hint={d.push ? '푸시 알림 켜짐' : '푸시 알림 꺼짐'}
        >
          <button
            disabled={busy}
            onClick={async () => {
              if (await askConfirm('이 기기의 모바일 앱 연결과 푸시 알림을 해제할까요?', '연결 해제'))
                void run('revoke', d.id)
            }}
          >
            연결 해제
          </button>
        </Row>
      ))}
      {info?.address && !info.push && (
        <p className="mobile-pair-note">푸시 알림을 받으려면 호스트에 APNs 설정이 필요합니다.</p>
      )}
    </Group>
  )
}
