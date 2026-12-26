import { askConfirm } from '../../web/confirm.ts'
import { useState } from 'react'
import { Plus, RotateCcw } from 'lucide-react'
import { sections } from '../../shared/plugins.ts'
import { useOrbit } from '../../web/ui.tsx'
import { railChoices, railVisible } from '../../web/navigation.tsx'
import { Appearance, mac } from '../../web/device.tsx'
import {
  binding,
  chord,
  keyLabel,
  configure,
  deviceDefaults,
  useDevice,
  commands,
  eventNames,
  type Shortcut,
  type Device,
} from '../../web/preferences.ts'
import { deliver, requestNotifications } from '../../web/notifications.tsx'
import { Choice, Check, Disclosure, Group, Range, Row, Segmented, Toggle, useHost } from './controls.tsx'
import { TerminalPreferences } from '../../web/terminal-settings.tsx'

export function Display() {
  const d = useDevice()
  const { state } = useOrbit()
  function visibility(key: string, label: string, hint?: string, shown = !d.hidden[key]) {
    return (
      <Toggle
        key={key}
        title={label}
        hint={hint}
        value={shown}
        change={(v) => configure({ hidden: { ...d.hidden, [key]: !v } })}
      />
    )
  }
  return (
    <>
      <Group title="화면 및 접근성">
        <div className="settings-appearance-row" data-settings-row="">
          <Appearance />
        </div>
        <Segmented
          title="인터페이스 글꼴"
          value={d.uiFont}
          options={[
            ['system', '시스템'],
            ['serif', '명조'],
            ['mono', '고정폭'],
          ]}
          change={(v) => configure({ uiFont: v as Device['uiFont'] })}
        />
        <Range title="화면 확대·축소" field="zoom" unit="%" min={0.8} max={1.3} step={0.05} />
        <Check field="contrast" title="텍스트 대비 높이기" />
        <Check
          field="reduce"
          title="애니메이션 줄이기"
          hint="사이드바 전환과 패널 열기 효과를 즉시 반영합니다."
        />
      </Group>

      <Group
        title="사이드바 구성"
        description="액티비티 바의 바로가기와 작업 영역에 표시할 섹션을 선택합니다."
      >
        <Check
          field="dense"
          title="간격 좁게 표시"
          hint="봇과 열린 대화 목록의 행 높이를 줄여 더 많은 항목을 한눈에 봅니다."
        />
        {visibility(
          'projectPages',
          '프로젝트의 작업 페이지 표시',
          '프로젝트 트리 아래에 작업 페이지를 함께 펼칩니다.',
        )}
        {sections.map((item) => visibility('section:' + item.id, item.title + ' 섹션 표시'))}
        {railChoices().map(({ id, label }) =>
          visibility('nav:' + id, label, undefined, railVisible(id, d.hidden)),
        )}
        {state.projects.length > 0 && (
          <Disclosure title="프로젝트 표시" count={state.projects.length}>
            {state.projects.map((p) => visibility('project:' + p.id, p.id))}
          </Disclosure>
        )}
      </Group>
    </>
  )
}

export function ChatOptions() {
  const d = useDevice()
  const [note, say] = useState('')
  const { font, size, codeSize, leading, width } = deviceDefaults
  return (
    <>
      <Group title="메시지 및 입력">
        <Segmented
          title="전송 키"
          hint="Shift + Enter는 항상 줄을 바꿉니다."
          value={d.enter ? 'enter' : 'mod'}
          options={[
            ['enter', 'Enter'],
            ['mod', '⌘ / Ctrl + Enter'],
          ]}
          change={(v) => configure({ enter: v === 'enter' })}
        />
        <Choice
          title="새 메시지 따라가기"
          value={d.follow}
          options={[
            ['bottom', '끝을 보고 있을 때만'],
            ['always', '항상'],
            ['never', '직접 스크롤'],
          ]}
          change={(v) => configure({ follow: v as Device['follow'] })}
        />
        <Check field="jump" title="보낸 후 최신 메시지로 이동" />
        <Check field="spell" title="맞춤법 검사 및 자동 수정" hint="기기의 언어와 입력기 설정을 따릅니다." />
        <Check field="tools" title="작업 진행 내역 표시" />
        <Check
          field="suggestions"
          title="다음 메시지 자동 제안"
          hint="답변에 맞는 후속 질문을 이 기기에서 추천합니다. Tab을 누르면 초안에만 넣습니다."
        />
      </Group>

      <Group
        title="대화 모양"
        action={
          <button className="btn-sm" onClick={() => configure({ font, size, codeSize, leading, width })}>
            <RotateCcw />
            초기화
          </button>
        }
      >
        <div className="settings-card-pad" data-settings-row="">
          <div className="chat-example">
            다음 작업을 정리했습니다.
            <br />
            <code>orbit doctor</code>로 실행 환경을 확인하세요.
          </div>
        </div>
        <Segmented
          title="대화 글꼴"
          value={d.font}
          options={[
            ['system', '시스템'],
            ['serif', '명조'],
            ['mono', '고정폭'],
          ]}
          change={(v) => configure({ font: v as Device['font'] })}
        />
        <Range title="본문 크기" field="size" min={12} max={24} unit="px" />
        <Range title="코드 크기" field="codeSize" min={11} max={22} unit="px" />
        <Range title="줄 높이" field="leading" min={1.3} max={2.1} step={0.05} />
        <Range title="최대 너비" field="width" min={540} max={1200} step={4} unit="px" />
      </Group>

      <Group
        title="빠른 명령"
        description="이 기기의 대화 입력창에서 /내:이름으로 불러옵니다. 초안을 확인한 후 직접 전송하세요."
      >
        {d.templates.map((t, i) => (
          <Row key={t.name} title={'/내:' + t.name} hint={t.text}>
            <button
              className="btn-sm"
              onClick={async () => {
                if (await askConfirm('이 명령을 삭제할까요?'))
                  configure({ templates: d.templates.filter((_, j) => i !== j) })
              }}
            >
              삭제
            </button>
          </Row>
        ))}
        <div className="settings-card-pad" data-settings-row="">
          <form
            className="template-form"
            onSubmit={(e) => {
              e.preventDefault()
              const form = e.currentTarget
              const data = new FormData(form)
              const name = String(data.get('name')).trim()
              const text = String(data.get('text')).trim()
              if (/[\s/]/.test(name)) return say('명령 이름에서 공백과 /를 제거하세요.')
              if (!name || !text || d.templates.some((t) => t.name === name))
                return say('이름과 내용을 입력하고 중복 이름을 확인하세요.')
              if (configure({ templates: [...d.templates, { name, text }] })) {
                form.reset()
                say('저장했습니다.')
              } else say('최대 50개까지 저장할 수 있습니다.')
            }}
          >
            <input
              name="name"
              aria-label="빠른 명령 이름"
              placeholder="명령 이름 (예: 주간요약)"
              maxLength={36}
              required
            />
            <textarea
              name="text"
              rows={3}
              aria-label="명령 내용"
              placeholder="반복해서 사용할 요청 문구"
              maxLength={6000}
              required
            />
            <div className="actions">
              {note && <small role="status">{note}</small>}
              <button className="btn-sm primary">
                <Plus />
                명령 추가
              </button>
            </div>
          </form>
        </div>
      </Group>
    </>
  )
}

export function NotificationsPage() {
  const d = useDevice()
  const { state } = useOrbit()
  const [note, say] = useState('')
  const [working, wait] = useState(false)
  async function enable(value: boolean) {
    say('')
    if (!value) {
      configure({ alerts: false })
      return
    }
    wait(true)
    try {
      const ok = await requestNotifications()
      if (!ok) say('시스템 알림 권한이 없어 앱 안에서만 표시합니다.')
    } catch {
      say('시스템 알림을 사용할 수 없어 앱 안에서만 표시합니다.')
    } finally {
      configure({ alerts: true })
      wait(false)
    }
  }
  function target(k: string, name: string) {
    return (
      <Toggle
        key={k}
        title={name}
        value={!d.muted[k]}
        change={(v) => configure({ muted: { ...d.muted, [k]: !v } })}
      />
    )
  }
  const activeThreads = state.threads.filter((t) => !t.archived)

  return (
    <>
      <Group title="기기 알림">
        <Toggle
          title="알림 받기"
          value={d.alerts}
          change={enable}
          disabled={working}
          hint="이 기기에서 Orbit이 열려 있는 동안 알림을 받습니다."
        />
        {mac && state.release && state.mode === 'pi' && location.port === '47821' && (
          <Toggle
            title="Mac 앱 종료 후에도 작업 알림 받기"
            hint="이 Mac의 호스트가 실행 중일 때만 동작합니다. 대화 본문은 표시하지 않습니다."
            disabled={!d.alerts || working}
            value={d.alerts && d.backgroundAlerts}
            change={async (enabled) => {
              if (enabled && !(await requestNotifications().catch(() => false))) {
                say('Mac 시스템 설정에서 Orbit 알림을 허용하세요.')
                return
              }
              configure({ backgroundAlerts: enabled })
            }}
          />
        )}
        <Check field="focusMute" title="현재 보고 있는 대화 알림 끄기" />
        <Check
          field="muteHidden"
          title="숨긴 프로젝트 알림 끄기"
          hint="사이드바에서 숨긴 프로젝트에만 적용합니다."
        />
        <Check field="sound" title="알림음" />
        <Check
          field="preview"
          title="알림에 대화 이름과 요청 표시"
          hint="잠금 화면에서도 요청 제목이 보일 수 있습니다."
        />
        <Check
          field="badge"
          title="Dock에 읽지 않은 항목 수 표시"
          hint="Mac 앱 및 배지를 지원하는 브라우저에서 적용됩니다."
        />
        <Check field="quiet" title="방해금지 시간" hint="기기의 현지 시각을 기준으로 알림을 멈춥니다." />
        {d.quiet && (
          <Row title="알림을 끌 시간" hint={d.quietFrom === d.quietTo ? '하루 종일 끕니다.' : undefined}>
            <div className="time-pair">
              <input
                type="time"
                aria-label="방해금지 시작"
                value={d.quietFrom}
                onChange={(e) => configure({ quietFrom: e.target.value })}
              />
              <span>–</span>
              <input
                type="time"
                aria-label="방해금지 종료"
                value={d.quietTo}
                onChange={(e) => configure({ quietTo: e.target.value })}
              />
            </div>
          </Row>
        )}
        <Row title="알림 연결 확인" hint={note || '현재 기기의 시스템 알림 권한과 표시 상태를 점검합니다.'}>
          <button
            className="btn-sm"
            disabled={!d.alerts}
            onClick={async () =>
              say(
                (await deliver(
                  { title: '테스트 알림', body: 'Orbit 알림이 연결되었습니다.' },
                  () => {},
                ).catch(() => false))
                  ? '시스템에 알림을 보냈습니다.'
                  : '시스템 알림 권한을 확인하세요.',
              )
            }
          >
            테스트 알림 보내기
          </button>
        </Row>
      </Group>

      <Group title="알림을 받을 때">
        {Object.entries(eventNames).map(([k, title]) => (
          <Toggle
            key={k}
            title={title}
            value={d.events[k] !== false}
            change={(v) => configure({ events: { ...d.events, [k]: v } })}
          />
        ))}
      </Group>

      {(state.projects.length > 0 || activeThreads.length > 0) && (
        <Group title="대상별 알림 예외" description="프로젝트 알림을 끄면 하위 대화 알림도 함께 꺼집니다.">
          <Disclosure title="프로젝트와 대화별 알림" count={state.projects.length + activeThreads.length}>
            {state.projects.map((p) => target('project:' + p.id, p.id))}
            {activeThreads.map((t) => target('thread:' + t.id, t.name))}
          </Disclosure>
        </Group>
      )}
    </>
  )
}

export function Keyboard() {
  const d = useDevice()
  const [record, start] = useState<Shortcut>()
  const [note, say] = useState('')
  const ids = Object.keys(commands) as Shortcut[]
  const [query, filter] = useState('')
  const [custom, onlyCustom] = useState(false)
  const modified = (id: Shortcut) => binding(id) !== commands[id][1]
  const shown = ids.filter(
    (id) =>
      (!custom || modified(id)) &&
      (commands[id][0] + id + keyLabel(binding(id)) + binding(id))
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  )
  function change(id: Shortcut, key: string) {
    const conflict = key && ids.find((k) => k !== id && binding(k) === key)
    if (conflict) return say(commands[conflict][0] + '에 이미 사용 중입니다.')
    const bindings = { ...d.bindings, [id]: key }
    if (key === commands[id][1]) delete bindings[id]
    if (configure({ bindings })) {
      start(undefined)
      say(commands[id][0] + ' · ' + keyLabel(key))
    }
  }
  return (
    <>
      <Group
        title="앱 단축키"
        description={
          note || '단축키 버튼을 누른 다음 ⌘(또는 Ctrl)과 함께 새 키를 입력하세요. Esc로 취소합니다.'
        }
        action={
          <button
            className="btn-sm"
            onClick={() => {
              if (!configure({ bindings: {} })) return
              start(undefined)
              say('기본 단축키로 복원했습니다.')
            }}
          >
            <RotateCcw />
            기본값 복원
          </button>
        }
      >
        <div className="shortcut-filter">
          <input
            type="search"
            aria-label="명령 또는 단축키 검색"
            placeholder="명령 또는 단축키 검색"
            value={query}
            onChange={(e) => filter(e.target.value)}
          />
          <button className="btn-sm" aria-pressed={custom} onClick={() => onlyCustom(!custom)}>
            변경한 항목만
          </button>
        </div>
        {!shown.length && <p className="settings-card-pad">표시할 단축키가 없습니다.</p>}
        {shown.map((id) => {
          const recording = record === id
          const customized = modified(id)
          const locked = !!mac && id === 'settings'
          return (
            <Row
              key={id}
              title={commands[id][0]}
              badge={customized ? <span className="settings-inline-tag">사용자 지정</span> : undefined}
            >
              <button
                type="button"
                className={'keycap-btn' + (recording ? ' is-recording' : '')}
                data-record-key=""
                aria-label={commands[id][0] + ' 키 변경'}
                disabled={locked}
                onClick={() => {
                  start(id)
                  say('')
                }}
                onBlur={() => start(undefined)}
                onKeyDown={(e) => {
                  if (record !== id) return
                  if (e.key === 'Tab') return
                  e.preventDefault()
                  e.stopPropagation()
                  if (e.key === 'Escape') {
                    start(undefined)
                    return
                  }
                  if (['Meta', 'Shift', 'Alt', 'Control'].includes(e.key)) return
                  const key = chord(e.nativeEvent)
                  if (
                    !/^(Mod|Ctrl)\+(Shift\+)?(Alt\+)?([A-Z0-9,./;\\\[\]]|Arrow(Up|Down|Left|Right)|F([1-9]|1[0-2]))$/.test(
                      key,
                    ) ||
                    /^(Mod|Ctrl)\+[QWRTNXCVZALPHM]$/.test(key)
                  )
                    return say('편집·시스템 키를 제외한 문자, 숫자, 기호, 방향키 또는 F1~F12를 선택하세요.')
                  change(id, key)
                }}
              >
                {recording ? '키 입력…' : keyLabel(binding(id))}
              </button>
              {!locked && (
                <div className="shortcut-actions">
                  <button
                    className="plain"
                    disabled={!binding(id)}
                    aria-label={commands[id][0] + ' 해제'}
                    onClick={() => change(id, '')}
                  >
                    해제
                  </button>
                  <button
                    className="plain"
                    disabled={!customized}
                    aria-label={commands[id][0] + ' 기본값 복원'}
                    title={'기본값: ' + keyLabel(commands[id][1])}
                    onClick={() => change(id, commands[id][1])}
                  >
                    <RotateCcw size={14} />
                  </button>
                </div>
              )}
            </Row>
          )
        })}
      </Group>

      <Group title="터미널 입력 우선순위">
        <Check
          field="terminalKeys"
          title="터미널 안에서는 터미널 키 우선"
          hint="채팅·터미널 전환 단축키는 터미널 안에서도 항상 동작합니다."
        />
      </Group>
    </>
  )
}

export function TerminalOptions() {
  const d = useDevice()
  const { policy, save, busy } = useHost()
  return (
    <>
      <TerminalPreferences />
      <Group title="입력과 스크롤" description="새로 여는 터미널 연결부터 적용됩니다.">
        <Range title="줄 높이" field="terminalLeading" min={1} max={2} step={0.1} />
        <Range title="최소 색상 대비" field="terminalContrast" min={1} max={7} unit=":1" />
        <Range title="스크롤 속도" field="scrollSpeed" min={1} max={6} unit="×" />
        <Check field="brightBold" title="굵은 글자를 밝은 색으로 표시" />
        <Check field="scrollInput" title="입력할 때 맨 아래로 이동" />
        <Check field="blink" title="커서 깜박임" />
        <Check field="alt" title="Option을 Alt로 사용" />
        <Check field="copySelect" title="선택한 글자 자동 복사" />
        <Check field="trimCopy" title="복사할 때 공통 들여쓰기 제거" />
        <Check
          field="contextPaste"
          title="우클릭으로 붙여넣기"
          hint="클립보드를 읽을 수 있는 기기에서만 동작합니다."
        />
        <Check field="pasteLines" title="여러 줄 붙여넣기 전에 확인" />
        <Row title="단어 구분 문자" hint="두 번 클릭해 선택할 때 적용합니다. 비워 두면 기본값을 사용합니다.">
          <input
            className="compact-input"
            aria-label="단어 구분 문자"
            placeholder="기본 구분자"
            value={d.wordSeparator}
            maxLength={80}
            onChange={(e) => configure({ wordSeparator: e.target.value })}
          />
        </Row>
        <Choice
          title="호스트 최대 터미널 연결 수"
          hint="모든 기기에 적용되며 이미 열려 있는 연결은 닫지 않습니다."
          value={policy.terminalLimit}
          options={Array.from({ length: 32 }, (_, i) => [i + 1, i + 1 + '개'] as const)}
          disabled={busy}
          change={(v) => void save({ terminalLimit: Number(v) })}
        />
      </Group>
    </>
  )
}
