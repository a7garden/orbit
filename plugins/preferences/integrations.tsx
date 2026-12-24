import { Dropdown } from '../../web/dropdown.tsx'
import { askConfirm } from '../../web/confirm.ts'
import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { usePi } from '../../web/pi-controls.tsx'
import { useOrbit } from '../../web/ui.tsx'
import { Choice, CopyCommand, Disclosure, Group, Row, Toggle } from './controls.tsx'
import { SelectProject } from './system.tsx'
import type { Connector } from '../../server/connections.ts'

function Inventory({ id }: { id: string }) {
  const { state, go } = useOrbit()
  const bots = state.threads.filter((t) => t.project === id && t.kind === 'staff' && !t.paused && !t.archived)
  const [available, setAvailable] = useState<Record<string, { name: string; signature: string }[]>>({})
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
    setAvailable({})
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
    if (!item.probe || !await askConfirm(item.probe + '에 연결해 도구 이름만 확인할까요? 도구를 실행하지 않습니다.'))
      return
    wait(true)
    try {
      const r = await fetch('/api/connectors/' + encodeURIComponent(item.name) + '/check' + query, {
        method: 'POST',
        headers: { ...headers, 'X-Orbit-Confirm': item.probe },
      })
      const data = await r.json()
      if (r.ok) {
        setFound((v) => ({ ...v, [item.name]: data.tools }))
        setAvailable((v) => ({ ...v, [item.name]: data.available }))
      }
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

  async function ask(item: Connector, form: HTMLFormElement) {
    if (!item.probe || !item.revision) return
    const data = new FormData(form)
    const tool = String(data.get('tool'))
    const thread = String(data.get('thread'))
    const prompt = String(data.get('prompt')).trim()
    const signature = available[item.name]?.find((t) => t.name === tool)?.signature
    const bot = bots.find((t) => t.id === thread)
    if (!bot || !signature || !prompt) return
    let args
    try {
      args = JSON.parse(String(data.get('args')))
    } catch {
      return say('입력값은 JSON 객체여야 합니다.')
    }
    if (
      !await askConfirm(
        bot.name +
          ' 봇에 ' +
          item.name +
          '/' +
          tool +
          ' 조회를 한 번 허용할까요?\n' +
          item.probe +
          '\n' +
          JSON.stringify(args) +
          '\n결과는 모델에 전달됩니다. 읽기 전용 표시는 서버가 제공하므로 신뢰하는 서버만 허용하세요.',
      )
    )
      return
    wait(true)
    try {
      const r = await fetch('/api/connectors/' + encodeURIComponent(item.name) + '/ask' + query, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json', 'X-Orbit-Confirm': item.probe },
        body: JSON.stringify({ thread, prompt, tool, revision: item.revision, signature, arguments: args }),
      })
      if (!r.ok) return say((await r.json()).error)
      go('thread', thread)
    } catch {
      say('요청 결과를 확인하지 못했습니다. 다시 보내기 전에 대화를 확인하세요.')
    } finally {
      wait(false)
    }
  }

  async function change(item: Connector, patch: object, description: string) {
    if (
      !item.revision ||
      !await askConfirm(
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
    <Group
      title="프로젝트 MCP 서버"
      description="호스트 Mac에서 프로젝트의 .pi/mcp.json 노출 범위를 조정하고 로컬 읽기 전용 도구를 1회 허용할 수 있습니다."
      action={
        <button className="btn-sm" disabled={busy} onClick={load}>
          <RefreshCw className={busy ? 'spin' : ''} />
          새로고침
        </button>
      }
    >
      {items?.map((item) => {
        const disabled = busy || !local || !item.revision
        const names = [
          ...new Set([
            ...Object.keys(item.rules),
            ...(Object.hasOwn(found, item.name) ? found[item.name] : []),
          ]),
        ]
        return (
          <Disclosure
            key={item.name}
            title={item.name}
            subtitle={`${item.type} · ${item.enabled ? item.exposure : '사용 중지'}`}
          >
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
            <Row title="서버 도구 점검" hint={checks[item.name] || (item.probe ? '인증 없는 로컬 HTTP 엔드포인트만 조회합니다.' : '연결은 Pi에서 직접 확인하세요.')}>
              {item.probe ? (
                <button className="btn-sm" disabled={busy || !local} onClick={() => check(item)}>
                  연결 확인
                </button>
              ) : (
                <span className="settings-meta-badge">Pi 관리</span>
              )}
            </Row>
            {state.mode === 'pi' &&
              local &&
              Object.hasOwn(available, item.name) &&
              available[item.name].length > 0 &&
              (bots.length ? (
                <div className="settings-card-pad" data-settings-row="">
                  <form
                    className="mcp-ask-form"
                    onSubmit={(e) => {
                      e.preventDefault()
                      void ask(item, e.currentTarget)
                    }}
                  >
                    <label>
                      조회할 봇
                      <Dropdown name="thread">
                        {bots.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </Dropdown>
                    </label>
                    <label>
                      읽기 전용 도구
                      <Dropdown name="tool">
                        {available[item.name].map((t) => (
                          <option key={t.name}>{t.name}</option>
                        ))}
                      </Dropdown>
                    </label>
                    <label>
                      조회 인수 (JSON)
                      <textarea name="args" rows={2} defaultValue="{}" required maxLength={4096} />
                    </label>
                    <label>
                      봇에게 보낼 요청
                      <textarea name="prompt" rows={2} required maxLength={4000} />
                    </label>
                    <div className="actions">
                      <button className="btn-sm primary" disabled={busy}>
                        한 번 조회 요청
                      </button>
                    </div>
                  </form>
                </div>
              ) : (
                <div className="settings-card-pad">
                  <small>이 프로젝트에 배정된 활성 봇을 먼저 추가하세요.</small>
                </div>
              ))}
          </Disclosure>
        )
      })}
      {items?.length === 0 && (
        <Row
          title="등록된 프로젝트 MCP 서버가 없습니다."
          hint="프로젝트 폴더 터미널에서 로컬 MCP 서버를 추가할 수 있습니다."
        >
          <CopyCommand command="pi mcp add --local" />
        </Row>
      )}
      {note && (
        <div className="settings-card-pad">
          <p role="alert" className="error-text">
            {note}
          </p>
        </div>
      )}
    </Group>
  )
}

export function Integrations() {
  const { state } = useOrbit()
  const { data, busy, problem, reload } = usePi()
  return (
    <>
      <Group
        title="Pi 스킬과 프롬프트"
        description={
          state.mode !== 'pi'
            ? '로컬 Pi 모드에 연결하면 설치된 스킬과 슬래시 명령을 조회합니다.'
            : '대화 입력창에서 / 로 바로 실행할 수 있는 스킬과 프롬프트 목록입니다.'
        }
        action={
          <button className="btn-sm" disabled={state.mode !== 'pi' || busy} onClick={reload}>
            <RefreshCw className={busy ? 'spin' : ''} />
            새로고침
          </button>
        }
      >
        {state.mode !== 'pi' ? (
          <div className="settings-card-pad">
            <small>현재 미리보기 또는 관리 전용 모드입니다.</small>
          </div>
        ) : problem ? (
          <div className="settings-card-pad">
            <p role="alert" className="error-text">
              Pi 스킬 목록을 읽지 못했습니다.
            </p>
          </div>
        ) : !data ? (
          <div className="settings-card-pad">
            <small>불러오는 중…</small>
          </div>
        ) : data.commands.length ? (
          data.commands.map((command) => (
            <Row key={command.name} title={'/' + command.name} hint={command.description}>
              <span className="settings-meta-badge">{command.source}</span>
            </Row>
          ))
        ) : (
          <div className="settings-card-pad">
            <small>불러온 스킬 명령이 없습니다.</small>
          </div>
        )}
      </Group>

      <SelectProject>{(project) => <Inventory id={project.id} />}</SelectProject>
    </>
  )
}
