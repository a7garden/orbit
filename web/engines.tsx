import { Dropdown } from './dropdown.tsx'
import { engineNames, engines, type Override } from '../shared/preferences.ts'
import { useOrbit } from './ui.tsx'
export type Selection = Pick<Override, 'engine' | 'computer'>
export function EngineFields({
  value,
  change,
  bot = false,
  parent,
  scoped = false,
}: {
  value: Selection
  change: (next: Selection) => void
  bot?: boolean
  scoped?: boolean
  parent?: Selection
}) {
  const { state, busy } = useOrbit()
  const base = parent?.engine ?? state.policy?.engine ?? 'orbit'
  const engine = value.engine ?? base
  const computer = value.computer ?? parent?.computer ?? state.policy?.computer ?? 'cua'
  const geist = (id: typeof engine) => !!state.tools?.geist?.includes(id)
  const available = (id: typeof engine) =>
    id === 'orbit' || (state.mode === 'pi' && !!state.tools?.engines?.includes(id))
  return (
    <div className="engine-fields">
      <label>
        {scoped ? '대화 엔진' : bot ? '봇 엔진' : '기본 엔진'}
        <Dropdown
          disabled={busy}
          value={bot ? (value.engine ?? '') : engine}
          onChange={(e) => {
            const id = e.target.value as typeof engine | ''
            const next = id || base
            change({
              engine: id || null,
              computer: computer === 'agent' && !geist(next) ? 'off' : value.computer,
            })
          }}
        >
          {bot && <option value="">기본값 · {engineNames[base]}</option>}
          {engines.options.map((id) => (
            <option key={id} value={id} disabled={!available(id)}>
              {engineNames[id]}
              {!available(id) ? ' · 사용 불가' : ''}
            </option>
          ))}
        </Dropdown>
      </label>
      <small>
        {engine === 'orbit'
          ? 'Orbit이 대화 세션을 유지합니다. Pi의 로그인과 모델 설정을 사용합니다.'
          : '호스트 CLI의 계정과 도구 권한으로 실행합니다. 같은 CLI의 최근 대화만 전달하며 Pi 모델 설정은 적용되지 않습니다.'}
      </small>
      {state.tools?.platform !== 'win32' && (
        <>
          <label>
            Mac 앱 제어
            <Dropdown
              disabled={busy}
              value={bot ? (value.computer ?? '') : computer}
              onChange={(e) =>
                change({ engine: value.engine, computer: (e.target.value || null) as Selection['computer'] })
              }
            >
              {bot && <option value="">기본값</option>}
              <option value="cua">
                Orbit Cua Driver
                {!state.tools?.cua ? ' · 설치 필요' : !state.tools.cuaReady ? ' · 권한 필요' : ''}
              </option>
              <option disabled={!geist(engine)} value="agent">
                에이전트 도구 · Geist{!geist(engine) ? ' · 스킬 미감지' : ''}
              </option>
              <option value="off">사용 안 함</option>
            </Dropdown>
          </label>
          <small>
            {computer === 'off'
              ? '입력창의 + 메뉴에서 Mac 앱 조작 요청을 숨깁니다.'
              : computer === 'agent' && !geist(engine)
                ? '이 엔진에서 Geist를 찾지 못했습니다. 다른 도구를 선택하세요.'
                : '앱을 지정하고 요청을 승인해야 합니다. ' +
                  (computer === 'agent'
                    ? 'Geist 권한은 실행할 때 확인합니다.'
                    : '일반 대화에는 Mac 권한이 필요 없습니다.')}
          </small>
        </>
      )}
    </div>
  )
}
