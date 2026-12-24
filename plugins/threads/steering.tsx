import type { Run, Steering } from '../../shared/model.ts'
import { Fragment } from 'react'
import { Disclosure, Status } from '../../web/kit.tsx'

export async function direct(input: Steering, notice: (message: string) => void) {
  try {
    const response = await fetch('/api/steer', {
      method: 'POST',
      headers: { 'X-Orbit-Client': '1', 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(15000),
    })
    if (response.status >= 500) throw Error()
    const data = await response.json()
    if (data.status === 'accepted') return input.id
    if (response.ok && data.status !== 'refused') throw Error()
    notice('추가 지시를 전달하지 못했습니다. 현재 실행과 대기열을 확인하세요.')
  } catch {
    notice('전달 여부를 확인할 수 없습니다. 다시 보내기 전에 실행 기록을 확인하세요.')
  }
}

export function Directions({ run, recover }: { run: Run; recover?: (text: string) => void }) {
  return run.directions?.map((d) => (
    <Fragment key={d.request}>
      {d.priorReply && (
        <Disclosure label="추가 지시 전 답변">
          <p className="copy">{d.priorReply}</p>
        </Disclosure>
      )}
      <div className="direction orbit-enter">
        {d.status === 'accepted' ? (
          <Status tone="info">추가 지시 접수</Status>
        ) : d.status === 'unanswered' ? (
          <Status tone="warning">답변 없이 종료</Status>
        ) : d.status === 'refused' ? (
          <Status tone="danger">미전달</Status>
        ) : (
          <Status tone="warning">전달 확인 필요</Status>
        )}
        <p className="copy">{d.prompt}</p>
        {d.status === 'refused' && recover && (
          <button type="button" className="plain" onClick={() => recover(d.prompt)}>
            초안으로 가져오기
          </button>
        )}
      </div>
    </Fragment>
  ))
}
