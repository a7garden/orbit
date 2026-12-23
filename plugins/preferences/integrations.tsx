import { useEffect, useState } from 'react'
import { usePi } from '../../web/pi-controls.tsx'
import { useOrbit } from '../../web/ui.tsx'
import { Row, Choice, Toggle } from './controls.tsx'
import { SelectProject } from './system.tsx'
import type { Connector } from '../../server/connections.ts'

function Inventory({ id }: { id: string }) {
  const [items, show] = useState<Connector[]>()
  const [note, say] = useState('')
  const [found, setFound] = useState<Record<string, string[]>>({})
  const [checks, mark] = useState<Record<string, string>>({})
  const [busy, wait] = useState(false)
  const query = '?' + new URLSearchParams({ project: id })
  const headers = { 'X-Orbit-Client': '1' }
  async function load() {
    wait(true)
    say('')
    mark({})
    setFound({})
    try {
      const r = await fetch('/api/connectors' + query, { headers })
      if (!r.ok) throw Error()
      show(await r.json())
    } catch {
      show(undefined)
      say('프로젝트의 MCP 설정을 읽을 수 없습니다.')
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    void load()
  }, [id])
  async function check(item: Connector) {
    if (!item.probe || !confirm(item.probe + '에 연결해 도구 이름만 확인할까요? 도구를 실행하지 않습니다.'))
      return
    wait(true)
    try {
      const r = await fetch('/api/connectors/' + encodeURIComponent(item.name) + '/check' + query, {
        method: 'POST',
        headers: { ...headers, 'X-Orbit-Confirm': item.probe },
      })
      const data = await r.json()
      if (r.ok) setFound((v) => ({ ...v, [item.name]: data.tools }))
      mark((m) => ({
        ...m,
        [item.name]: r.ok
          ? '연결됨 · ' + (data.tools.join(', ') || '도구 없음') + (data.more ? ' 외 추가 항목' : '')
          : data.error,
      }))
    } catch {
      say('호스트에 연결하지 못했습니다.')
    } finally {
      wait(false)
    }
  }
  async function change(item: Connector, patch: object, description: string) {
    if (
      !item.revision ||
      !confirm(
        id +
          ' 프로젝트의 .pi/mcp.json에서 ' +
          item.name +
          ' 설정을 변경할까요?\n' +
          description +
          '\nPi가 다음에 읽을 때 반영됩니다. 서버를 활성화하기 전 등록된 실행 명령이나 주소를 직접 확인하세요.',
      )
    )
      return
    wait(true)
    try {
      const r = await fetch('/api/connectors/' + encodeURIComponent(item.name) + '/config' + query, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json', 'X-Orbit-Confirm': item.revision },
        body: JSON.stringify(patch),
      })
      if (!r.ok) {
        say((await r.json()).error)
        return
      }
      await load()
    } catch {
      say('저장 결과를 확인하지 못했습니다. 목록을 다시 확인하세요.')
    } finally {
      wait(false)
    }
  }
  const levels = [
    ['hidden', '숨김'],
    ['codemode', '코드 모드'],
    ['deferred', '필요할 때 노출'],
    ['direct', '직접 노출'],
  ] as const
  const local = location.hostname === '127.0.0.1'
  return (
    <>
      {items?.map((item) => {
        const disabled = busy || !local || !item.revision
        const names = [
          ...new Set([
            ...Object.keys(item.rules),
            ...(Object.hasOwn(found, item.name) ? found[item.name] : []),
          ]),
        ]
        return (
          <details key={item.name}>
            <summary>
              {item.name} · {item.type} · {item.enabled ? item.exposure : '사용 중지'}
            </summary>
            <Toggle
              title="프로젝트 서버 사용"
              value={item.enabled}
              disabled={disabled}
              change={(enabled) => change(item, { enabled }, enabled ? '사용' : '사용 중지')}
            />
            <Choice
              title="기본 도구 노출"
              value={item.exposure}
              disabled={disabled}
              options={levels}
              change={(exposure) => change(item, { exposure }, '기본 노출: ' + exposure)}
            />
            {names.map((tool) => (
              <Choice
                key={tool}
                title={tool}
                value={Object.hasOwn(item.rules, tool) ? item.rules[tool] : ''}
                disabled={disabled}
                options={[['', '개별 규칙 없음'], ...levels]}
                change={(v) =>
                  change(item, { tool, exposure: v || null }, tool + ' → ' + (v || '개별 규칙 삭제'))
                }
              />
            ))}
            {item.probe ? (
              <button disabled={busy || !local} onClick={() => check(item)}>
                연결 확인
              </button>
            ) : (
              <small>연결은 Pi에서 확인하세요.</small>
            )}
          </details>
        )
      })}
      {Object.entries(checks).map(([k, v]) => (
        <p role="status" key={k}>
          {k} · {v}
        </p>
      ))}
      {items?.length === 0 && <p className="hint">.pi/mcp.json에 등록된 프로젝트 서버가 없습니다.</p>}
      {note && <p role="alert">{note}</p>}
      <button disabled={busy} onClick={load}>
        목록 새로고침
      </button>
      <p className="hint">
        새 서버는 해당 폴더에서 pi mcp add --local로 등록하세요. 호스트 Mac에서 프로젝트의 서버와 도구 노출을
        변경할 수 있습니다. 현재 실행 중인 세션에는 반영되지 않습니다. 인증이 없는 로컬 HTTP 서버만
        점검합니다. Orbit 봇에게 별도로 도구를 부여하지 않습니다.
      </p>
    </>
  )
}
export function Integrations() {
  const { state } = useOrbit()
  const { data, busy, problem, reload } = usePi()
  return (
    <>
      <section>
        <div className="subhead">
          <h2>Pi 스킬과 프롬프트</h2>
          <button disabled={state.mode !== 'pi' || busy} onClick={reload}>
            새로고침
          </button>
        </div>
        {state.mode !== 'pi' ? (
          <p className="hint">Pi 모드에서 설치된 스킬을 확인할 수 있습니다.</p>
        ) : problem ? (
          <p role="alert">Pi 스킬을 읽지 못했습니다.</p>
        ) : !data ? (
          <small>확인 중…</small>
        ) : data.commands.length ? (
          data.commands.map((command) => (
            <Row key={command.name} title={'/' + command.name} hint={command.description}>
              <span>{command.source}</span>
            </Row>
          ))
        ) : (
          <small>불러온 명령이 없습니다.</small>
        )}
      </section>
      <section>
        <h2>프로젝트 MCP</h2>
        <SelectProject>{(project) => <Inventory id={project.id} />}</SelectProject>
      </section>
    </>
  )
}
