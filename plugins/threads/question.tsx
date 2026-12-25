import { useState } from 'react'
import type { PendingQuestion } from '../../shared/interaction.ts'

export function QuestionPrompt({ question: q }: { question: PendingQuestion }) {
  const [text, set] = useState(q.kind === 'editor' ? (q.detail ?? '') : '')
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const input = q.kind === 'input' || q.kind === 'editor'
  async function answer(value: string | null) {
    if (busy) return
    wait(true)
    try {
      const response = await fetch('/api/questions/' + q.id, {
        method: 'POST',
        headers: { 'X-Orbit-Client': '1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ value }),
      })
      if (!response.ok) throw Error()
    } catch {
      warn('응답하지 못했습니다. 요청이 이미 처리됐거나 연결이 끊겼습니다.')
      wait(false)
    }
  }
  const cancel = (
    <button disabled={busy} onClick={() => void answer(null)}>
      {q.kind === 'tool' ? '거절' : '취소'}
    </button>
  )
  return (
    <section className="turn-question" role="group" aria-label={q.title}>
      <small>{q.kind === 'tool' ? '5분 후 자동 취소' : 'Pi 확장 요청 · 5분 후 자동 취소'}</small>
      <b>{q.title}</b>
      {q.kind === 'tool' && <small>실행 대상만 표시합니다. 파일 본문과 전체 인수는 표시하지 않습니다.</small>}
      {!input && q.detail && <pre>{q.detail}</pre>}
      {input && (
        <>
          <textarea
            aria-label={q.title}
            rows={q.kind === 'editor' ? 5 : 2}
            value={text}
            maxLength={4000}
            placeholder={q.kind === 'input' ? q.detail : undefined}
            onChange={(e) => set(e.target.value)}
          />
          <small>비밀번호나 인증 코드는 입력하지 마세요.</small>
        </>
      )}
      <div className={q.kind === 'select' ? 'actions question-options' : 'actions'}>
        {q.kind !== 'select' && cancel}
        {q.kind === 'select' ? (
          q.choices?.map((choice, i) => (
            <button key={i} disabled={busy} onClick={() => void answer(choice)}>
              {choice}
            </button>
          ))
        ) : (
          <button className="primary" disabled={busy} onClick={() => void answer(input ? text : 'yes')}>
            {input ? '답변 보내기' : q.kind === 'tool' ? '이번만 허용' : '확인'}
          </button>
        )}
        {q.kind === 'select' && cancel}
      </div>
      {error && <small role="alert">{error}</small>}
    </section>
  )
}
