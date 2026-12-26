import { useState } from 'react'
import { useDevice, configure, type Device } from '../../web/preferences.ts'
import { Check, Group, Segmented } from './controls.tsx'
import { Usage } from '../../web/pi-controls.tsx'
import { useOrbit } from '../../web/ui.tsx'
import { summarizeUsage } from '../../shared/usage.ts'

export function UsagePage() {
  const { state, go } = useOrbit()
  const [by, select] = useState<'thread' | 'project' | 'model' | 'automation'>('thread')
  const rows = summarizeUsage(state, by)
  const d = useDevice()
  const format = (n: number) =>
    n.toLocaleString('ko-KR', d.shortTokens ? { notation: 'compact', maximumFractionDigits: 1 } : {})
  return (
    <article className="page preferences usage-page activity-page">
      <header className="heading">
        <div>
          <h1>사용량</h1>
          <p className="settings-page-desc">
            Pi가 보고한 모델별 누적 토큰 통계이며 실제 청구 내역과는 다를 수 있습니다.
          </p>
        </div>
        <button className="btn-sm" onClick={() => go('settings', 'agent')}>
          Pi 및 모델 설정
        </button>
      </header>

      <Group
        title="세션 토큰 집계"
        action={
          <div className="segment segment-sm" role="group" aria-label="사용량 기준">
            {(
              [
                ['thread', '대화별'],
                ['model', '모델별'],
                ['project', '프로젝트별'],
                ['automation', '자동화별'],
              ] as const
            ).map(([k, label]) => (
              <button key={k} type="button" aria-pressed={by === k} onClick={() => select(k)}>
                {label}
              </button>
            ))}
          </div>
        }
      >
        {rows.length ? (
          <div className="table-scroll usage-table-wrap">
            {by === 'automation' && <small>매번 새 세션으로 실행한 자동화만 집계합니다.</small>}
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
                        <button className="plain usage-link" onClick={() => go('thread', r.key)}>
                          {r.name}
                        </button>
                      ) : (
                        r.name
                      )}
                    </td>
                    <td>{format(r.input)}</td>
                    <td>{format(r.output)}</td>
                    <td>
                      <b>{format(r.total)}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="settings-card-pad">
            <small>아직 Pi가 보고한 세션 토큰 사용량이 없습니다.</small>
          </div>
        )}
      </Group>

      <Group title="표시 형식">
        <Segmented
          title="사이드바 프로바이더 사용량"
          value={d.quotaMode}
          options={[
            ['left', '남은 비율'],
            ['used', '사용한 비율'],
            ['hidden', '숨기기'],
          ]}
          change={(v) => configure({ quotaMode: v as Device['quotaMode'] })}
        />
        <Check
          field="shortTokens"
          title="토큰 수를 짧게 표시"
          hint="예: 124,500 대신 12.5만 형태로 요약합니다."
        />
      </Group>

      <Group title="계정 한도">
        <div className="settings-card-pad">
          <Usage />
        </div>
      </Group>
    </article>
  )
}
