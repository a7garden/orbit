import { useState } from 'react'
import { ChevronRight, Folder, Layers3, MessagesSquare, Pencil, Plus, SlidersHorizontal } from 'lucide-react'
import { layers, type Group, type Layer, type Project } from '../shared/model.ts'
import { Avatar, Icon, useOrbit } from './ui.tsx'

function Layers({ items }: { items: Layer[] }) {
  return items.length ? (
    <div className="layers">
      {items.map((layer, i) => (
        <section key={i}>
          <h3>{layer.label}</h3>
          <p className="copy">{layer.instructions || '작성된 지침 없음'}</p>
        </section>
      ))}
    </div>
  ) : (
    <p className="hint">상속한 지침이 없습니다.</p>
  )
}

export function ProjectPage({ project: p }: { project: Project }) {
  const { state, edit, go } = useOrbit()
  const sessions = state.threads.filter((t) => t.project === p.id && !t.archived)
  return (
    <article className="page">
      <header className="heading">
        <h1>{p.id}</h1>
        <Icon label="프로젝트 설정" onClick={() => edit({ kind: 'project', project: p })}>
          <SlidersHorizontal />
        </Icon>
      </header>
      <p className="path">{p.folder}</p>
      <section>
        <div className="subhead">
          <h2>대화</h2>
          <button className="primary" onClick={() => edit({ kind: 'session', project: p.id })}>
            <Plus />새 대화
          </button>
        </div>
        {sessions.length ? (
          sessions.map((t) => (
            <button className="link-row" key={t.id} onClick={() => go('thread', t.id)}>
              {t.kind === 'staff' ? <Avatar thread={t} /> : <MessagesSquare />}
              <span>{t.name}</span>
              <ChevronRight />
            </button>
          ))
        ) : (
          <p className="hint">같은 폴더에서 대화를 여러 개 열 수 있습니다.</p>
        )}
      </section>
      <section>
        <h2>적용 지침</h2>
        <Layers items={layers(state, p)} />
        <small>위 순서대로 요청에 포함됩니다. 프로젝트의 AGENTS.md는 Pi에서 별도로 처리합니다.</small>
      </section>
    </article>
  )
}

export function GroupPage({ group: g }: { group: Group }) {
  const { state, edit, go } = useOrbit()
  return (
    <article className="page">
      <header className="heading">
        <h1>{g.id}</h1>
        <button onClick={() => edit({ kind: 'group', group: g })}>
          <Pencil />
          그룹 설정
        </button>
      </header>
      <section>
        <h2>그룹 지침</h2>
        <p className="copy">{g.instructions || '등록한 지침이 없습니다.'}</p>
        <small>하위 그룹과 프로젝트의 다음 요청부터 적용됩니다.</small>
      </section>
      <section>
        <div className="subhead">
          <h2>프로젝트</h2>
          <div className="controls">
            <button onClick={() => edit({ kind: 'group', parent: g.id })}>
              <Plus />
              하위 그룹
            </button>
            <button onClick={() => edit({ kind: 'project', parent: g.id })}>
              <Plus />
              폴더
            </button>
          </div>
        </div>
        {state.groups
          .filter((s) => s.parent === g.id)
          .map((s) => (
            <button className="link-row" key={s.id} onClick={() => go('group', s.id)}>
              <Layers3 />
              <span>{s.id}</span>
              <ChevronRight />
            </button>
          ))}
        {state.projects
          .filter((p) => p.group_id === g.id)
          .map((p) => (
            <button className="link-row" key={p.id} onClick={() => go('project', p.id)}>
              <Folder />
              <span>{p.id}</span>
              <ChevronRight />
            </button>
          ))}
      </section>
    </article>
  )
}

export function Settings() {
  const { state, edit, execute, busy } = useOrbit()
  const [value, set] = useState(state.global)
  const [saved, mark] = useState(false)
  const [checking, check] = useState('')
  async function verifyTools() {
    check('확인 중…')
    try {
      const response = await fetch('/api/tools/refresh', {
        method: 'POST',
        headers: { 'X-Orbit-Client': '1' },
      })
      if (!response.ok) throw Error()
      check('확인 완료')
    } catch {
      check('연결을 확인하세요.')
    }
  }
  return (
    <article className="page">
      <header className="heading">
        <h1>설정</h1>
      </header>
      <section>
        <h2>실행 환경</h2>
        <p>
          {state.mode === 'pi'
            ? '이 Mac의 Pi · 기존 로그인과 기본 모델을 사용합니다. 대화 기록은 직원별로 분리됩니다.'
            : state.mode === 'roam'
              ? 'Pi Roam 서버 연결됨 · 모델은 별도 설정'
              : state.mode === 'preview'
                ? '미리보기 · 임시 Pi Roam과 로컬 테스트 모델을 사용합니다. 종료하면 모든 예시 데이터가 삭제됩니다.'
                : '관리 전용 · 이 Mac의 Pi를 사용하려면 --pi 옵션으로 시작하세요.'}
        </p>
      </section>
      <section>
        <div className="subhead">
          <h2>Mac 도구</h2>
          <button type="button" onClick={verifyTools} disabled={checking === '확인 중…'}>
            도구 다시 확인
          </button>
        </div>
        <p>
          Chrome · {state.tools?.chrome ? '설치됨' : '설치 확인 필요'}
          <br />
          Cua Driver · {state.tools?.cua ?? '찾지 못함'}
        </p>
        <small>
          {state.tools?.cuaReady
            ? '손쉬운 사용과 화면 기록 권한이 있습니다.'
            : 'Mac 앱을 조작하려면 CuaDriver에 손쉬운 사용과 화면 기록 권한을 허용하세요.'}
        </small>
        <div role="status">
          <small>{checking}</small>
        </div>
      </section>
      {state.threads.some((t) => t.archived === 1) && (
        <section>
          <h2>보관한 직원</h2>
          {state.threads
            .filter((t) => t.archived)
            .map((t) => (
              <div key={t.id} className="subhead">
                <button className="plain" onClick={() => edit({ kind: 'staff', staff: t })}>
                  <Avatar thread={t} />
                  {t.name}
                </button>
                <button
                  disabled={busy}
                  onClick={() => void execute({ type: 'staff.archive', id: t.id, archived: false })}
                >
                  복원
                </button>
              </div>
            ))}
          <small>복원해도 자동화는 일시 정지 상태로 남습니다.</small>
        </section>
      )}
      <section>
        <h2>전체 지침</h2>
        <label>
          <small>모든 직원과 프로젝트의 새 요청에 적용합니다. 도구 권한을 부여하지는 않습니다.</small>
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
      <section>
        <div className="subhead">
          <h2>공유 규칙</h2>
          <button onClick={() => edit({ kind: 'pack' })}>
            <Plus />
            규칙 추가
          </button>
        </div>
        <p className="hint">서로 다른 그룹에서도 프로젝트 설정에서 같은 규칙을 선택할 수 있습니다.</p>
        {state.packs.map((pack) => (
          <button className="link-row" key={pack.id} onClick={() => edit({ kind: 'pack', pack: pack.id })}>
            <span>{pack.id}</span>
            <Pencil />
          </button>
        ))}
      </section>
    </article>
  )
}
