import { useEffect, useRef, useState } from 'react'
import { Group, Row } from './controls.tsx'

const providers = [
  ['openai-codex', 'ChatGPT · Codex'],
  ['github-copilot', 'GitHub Copilot'],
] as const
const headers = { 'X-Orbit-Client': '1' }

export function PiAccounts({ reload }: { reload: () => void }) {
  const [configured, setConfigured] = useState<string[]>()
  const [status, setStatus] = useState('계정 설정 확인 중…')
  const [pending, setPending] = useState<string>()
  const [challenge, show] = useState<{ url: string; code: string }>()
  const active = useRef<AbortController | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    void fetch('/api/pi/accounts', { headers, signal: controller.signal })
      .then(async (response) => {
        if (response.status === 403) {
          setStatus('계정 연결은 원격 접속을 사용하지 않는 로컬 Pi 호스트에서만 가능합니다.')
          return
        }
        if (!response.ok) throw Error()
        const { configured } = await response.json()
        setConfigured(configured)
        setStatus('이 호스트의 Pi와 로그인을 공유합니다. 계정을 바꾸면 다른 대화에도 적용됩니다.')
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus('계정 설정을 확인하지 못했습니다.')
      })
    return () => {
      controller.abort()
      active.current?.abort()
    }
  }, [])
  async function login(id: string) {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setPending(id)
    setStatus('로그인 코드를 요청하는 중…')
    try {
      const response = await fetch('/api/pi/login/' + id, {
        method: 'POST',
        headers: { ...headers, 'X-Orbit-Confirm': 'login-' + id },
        signal: controller.signal,
      })
      if (response.status === 409) {
        setStatus('다른 창에서 로그인이 진행 중입니다.')
        return
      }
      if (!response.ok || !response.body) throw Error()
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
      let buffer = ''
      for (;;) {
        const next = await reader.read()
        if (next.done) throw Error()
        const parts = (buffer + next.value).split('\n')
        buffer = parts.pop()!
        for (const part of parts) {
          const event = JSON.parse(part)
          if (event.failed) throw Error()
          if (event.done) {
            setConfigured((previous) => [...new Set([...(previous ?? []), id])])
            setStatus('로그인했습니다. 모델 목록을 새로고칩니다.')
            reload()
            return
          }
          show(event)
          setStatus('인증 페이지에서 아래 코드를 입력하세요. 이 설정을 닫으면 대기 중인 로그인이 취소됩니다.')
        }
      }
    } catch {
      setStatus(
        controller.signal.aborted
          ? '로그인을 취소했습니다.'
          : '로그인이 완료되지 않았습니다. 기기 코드 로그인 허용 여부와 연결을 확인하고 다시 시도하세요.',
      )
    } finally {
      controller.abort()
      active.current = null
      setPending(undefined)
      show(undefined)
    }
  }
  return (
    <Group title="Pi 계정" description={<span role="status">{status}</span>}>
      {configured &&
        providers.map(([id, label]) => (
          <Row
            key={id}
            title={label}
            hint={
              pending === id && challenge ? (
                <>
                  <code>{challenge.code}</code> ·{' '}
                  <a href={challenge.url} target="_blank" rel="noopener noreferrer">
                    인증 페이지 열기
                  </a>
                </>
              ) : configured.includes(id) ? (
                'Pi에 등록됨'
              ) : (
                '등록된 계정 없음'
              )
            }
          >
            {pending === id ? (
              <button className="btn-sm" onClick={() => active.current?.abort()}>
                취소
              </button>
            ) : (
              <button className="btn-sm" disabled={!!pending} onClick={() => void login(id)}>
                {configured.includes(id) ? '다시 로그인' : '로그인'}
              </button>
            )}
          </Row>
        ))}
    </Group>
  )
}
