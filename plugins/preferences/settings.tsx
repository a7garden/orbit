import { AgentPreferences } from '../../web/pi-controls.tsx'
import { TerminalPreferences } from '../../web/terminal-settings.tsx'
import { Access, Appearance, Environment, Remote } from '../../web/device.tsx'
import { useState } from 'react'
import { ChevronRight, Pencil, Plus } from 'lucide-react'
import { Avatar, useOrbit } from '../../web/ui.tsx'

export function Settings() {
  const { state, edit, execute, busy, current, go } = useOrbit()
  const [value, set] = useState(state.global)
  const [saved, mark] = useState(false)
  const tabs = [
    ['', '일반'],
    ['agent', 'Pi와 대화'],
    ['terminal', '터미널'],
    ['access', 'Mac 권한'],
    ['rules', '지침과 규칙'],
    ['archived', '보관함'],
  ]
  const tab = tabs.find(([key]) => key === current)?.[1] ?? '일반'
  const archived = state.threads.some((t) => t.archived === 1)
  return (
    <article className="page preferences">
      <header className="heading">
        <h1>설정</h1>
        <button className="plain" onClick={() => go('setup')}>
          시작 안내 보기
          <ChevronRight />
        </button>
      </header>
      <div className="pref-tabs" role="group" aria-label="설정 항목">
        {tabs
          .filter(([key]) => key !== 'archived' || archived || current === 'archived')
          .map(([key, item]) => (
            <button key={item} aria-pressed={item === tab} onClick={() => go('settings', key)}>
              {item}
            </button>
          ))}
      </div>
      {tab === '일반' && (
        <>
          <section>
            <Appearance />
          </section>
          <section>
            <h2>실행 환경</h2>
            {state.release && (
              <small>
                orbit {state.release.version} · {state.release.revision.slice(0, 8)}
              </small>
            )}
            <Environment />
          </section>
          <Remote />
          <section>
            <h2>키보드 단축키</h2>
            <div className="shortcuts-grid">
              {(
                [
                  ['빠른 이동', '⌘K'],
                  ['우측 패널 전환', '⌘J'],
                  ['설정 열기', '⌘,'],
                  ['대화 명령어', '/'],
                ] as const
              ).map(([label, key]) => (
                <div className="shortcut-item" key={key}>
                  <span>{label}</span>
                  <kbd>{key}</kbd>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
      {tab === 'Pi와 대화' && <AgentPreferences />}
      {tab === '터미널' && <TerminalPreferences />}
      {tab === 'Mac 권한' && (
        <section>
          <h2>Mac 앱 제어</h2>
          <p className="hint">
            {state.tools?.cua ? 'Cua Driver ' + state.tools.cua + ' · ' : ''}봇에게 Mac 앱 조작을 맡길 때만
            필요합니다. 앱을 지정한 요청은 실행 전에 따로 승인합니다.
          </p>
          <Access />
        </section>
      )}
      {tab === '보관함' && (
        <section>
          <h2>보관한 봇과 단체방</h2>
          {state.threads
            .filter((t) => t.archived)
            .map((t) => (
              <div key={t.id} className="subhead">
                <button
                  className="plain"
                  onClick={() => (t.kind === 'room' ? go('thread', t.id) : edit({ kind: 'staff', staff: t }))}
                >
                  <Avatar thread={t} />
                  {t.name}
                  {t.kind === 'room' ? ' · 단체방' : ''}
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    void execute(
                      t.kind === 'room'
                        ? { type: 'room.archive', id: t.id, revision: t.roomRevision!, archived: false }
                        : { type: 'staff.archive', id: t.id, archived: false },
                    )
                  }
                >
                  복원
                </button>
              </div>
            ))}
          <small>
            {archived ? '복원해도 자동화는 일시 정지 상태로 남습니다.' : '보관한 봇과 단체방이 없습니다.'}
          </small>
        </section>
      )}
      <section hidden={tab !== '지침과 규칙'}>
        <h2>전체 지침</h2>
        <label>
          <small>모든 봇과 프로젝트의 새 요청에 적용합니다. 도구 권한을 부여하지는 않습니다.</small>
          <textarea
            rows={5}
            maxLength={12000}
            aria-label="전체 지침"
            value={value}
            onChange={(e) => {
              set(e.target.value)
              mark(false)
            }}
          />
        </label>
        <div className="actions">
          {saved && <small role="status">저장했습니다.</small>}
          <button
            className="primary"
            disabled={busy || state.global === value.trim()}
            onClick={async () => {
              if (await execute({ type: 'global.save', instructions: value })) mark(true)
            }}
          >
            저장
          </button>
        </div>
      </section>
      <section hidden={tab !== '지침과 규칙'}>
        <div className="subhead">
          <h2>공유 규칙</h2>
          <button onClick={() => edit({ kind: 'pack' })}>
            <Plus />
            규칙 추가
          </button>
        </div>
        <p className="hint">서로 다른 그룹에서도 프로젝트 설정에서 같은 규칙을 선택할 수 있습니다.</p>
        {state.packs.length ? (
          state.packs.map((pack) => (
            <button className="link-row" key={pack.id} onClick={() => edit({ kind: 'pack', pack: pack.id })}>
              <span>{pack.id}</span>
              <Pencil />
            </button>
          ))
        ) : (
          <div className="inline-empty">
            <p>등록된 공유 규칙이 없습니다.</p>
            <button className="primary" onClick={() => edit({ kind: 'pack' })}>
              <Plus />첫 공유 규칙 만들기
            </button>
          </div>
        )}
      </section>
    </article>
  )
}
