import { useState } from 'react'
import { useDevice, configure, type Device } from '../../web/preferences.ts'
import { Check, Choice } from './controls.tsx'
import { Usage } from '../../web/pi-controls.tsx'
import { useOrbit } from '../../web/ui.tsx'
import { summarizeUsage } from '../../shared/usage.ts'

export function UsagePage() {
  const { state, go } = useOrbit()
  const [by, select] = useState<'thread' | 'project' | 'model'>('thread')
  const rows = summarizeUsage(state, by)
  const d = useDevice()
  const format = (n: number) =>
    n.toLocaleString('ko-KR', d.shortTokens ? { notation: 'compact', maximumFractionDigits: 1 } : {})
  return (
    <article className="page preferences usage-page">
      <header className="heading">
        <h1>사용량</h1>
        <button onClick={() => go('settings', 'agent')}>Pi 설정</button>
      </header>
      <div className="subhead">
        <h2>세션 토큰</h2>
        <select aria-label="사용량 기준" value={by} onChange={(e) => select(e.target.value as typeof by)}>
          <option value="thread">봇과 대화별</option>
          <option value="model">모델별</option>
          <option value="project">프로젝트별</option>
        </select>
      </div>
      <p className="hint">
        Pi가 보고한 모델별 누적 토큰입니다. 세부 내역이 없는 이전 통계만 마지막 모델에 표시하며 청구 내역과
        다를 수 있습니다.
      </p>
      {rows.length ? (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>이름</th>
                <th>입력</th>
                <th>출력</th>
                <th>전체</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td>
                    {by === 'thread' ? (
                      <button className="plain" onClick={() => go('thread', r.key)}>
                        {r.name}
                      </button>
                    ) : (
                      r.name
                    )}
                  </td>
                  <td>{format(r.input)}</td>
                  <td>{format(r.output)}</td>
                  <td>{format(r.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="inline-empty">아직 Pi가 보고한 세션 사용량이 없습니다.</p>
      )}
      <Choice
        title="사이드바 계정 한도"
        value={d.quotaMode}
        options={[
          ['left', '남은 비율'],
          ['used', '사용한 비율'],
          ['hidden', '숨기기'],
        ]}
        change={(v) => configure({ quotaMode: v as Device['quotaMode'] })}
      />
      <Check field="shortTokens" title="토큰 수를 짧게 표시" />
      <Usage />
    </article>
  )
}
