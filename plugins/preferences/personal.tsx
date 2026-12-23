import { useState } from 'react'
import { sections } from '../../shared/plugins.ts'
import { useOrbit } from '../../web/ui.tsx'
import { navigation } from '../../web/navigation.tsx'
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
import { Choice, Check, Range, Row, Toggle, useHost } from './controls.tsx'
import { TerminalPreferences } from '../../web/terminal-settings.tsx'

export function Display() {
  const d = useDevice(),
    { state } = useOrbit()
  function visibility(key: string, label: string) {
    return (
      <Toggle
        key={key}
        title={label}
        value={!d.hidden[key]}
        change={(v) => configure({ hidden: { ...d.hidden, [key]: !v } })}
      />
    )
  }
  return (
    <>
      <section>
        <Appearance />
        <Choice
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
        <Check field="reduce" title="애니메이션 줄이기" />
      </section>
      <section>
        <h2>사이드바</h2>
        {visibility('projectPages', '프로젝트의 작업 페이지 표시')}
        <Check field="dense" title="간격 좁게 표시" />
        {sections.map((item) => visibility('section:' + item.id, item.title))}
        {navigation()
          .filter((x) => x.id !== 'settings' && x.id !== 'inbox')
          .map((x) => visibility('nav:' + x.id, x.label))}
        {state.projects.length > 0 && (
          <details>
            <summary>프로젝트 표시</summary>
            {state.projects.map((p) => visibility('project:' + p.id, p.id))}
          </details>
        )}
      </section>
    </>
  )
}
export function ChatOptions() {
  const d = useDevice()
  const [note, say] = useState('')
  const { font, size, codeSize, leading, width } = deviceDefaults
  return (
    <>
      <section>
        <h2>메시지</h2>
        <Choice
          title="전송 키"
          value={d.enter ? 'enter' : 'mod'}
          options={[
            ['enter', 'Enter'],
            ['mod', '⌘ / Ctrl + Enter'],
          ]}
          change={(v) => configure({ enter: v === 'enter' })}
          hint="Shift + Enter는 항상 줄을 바꿉니다."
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
        <Check field="folder" title="입력창에 프로젝트와 Git 브랜치 표시" />
      </section>
      <section>
        <div className="subhead">
          <h2>대화 모양</h2>
          <button onClick={() => configure({ font, size, codeSize, leading, width })}>초기화</button>
        </div>
        <div className="chat-example">
          다음 작업을 정리했습니다.
          <br />
          <code>orbit doctor</code>로 실행 환경을 확인하세요.
        </div>
        <Choice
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
        <Range title="최대 너비" field="width" min={540} max={1200} step={20} unit="px" />
      </section>
      <section>
        <h2>빠른 명령</h2>
        <p className="hint">
          이 기기의 대화 입력창에서 /내:이름으로 불러옵니다. 초안을 확인한 후 직접 전송하세요.
        </p>
        {d.templates.map((t, i) => (
          <Row key={t.name} title={'/내:' + t.name} hint={t.text}>
            <button
              onClick={() => {
                if (confirm('이 명령을 삭제할까요?'))
                  configure({ templates: d.templates.filter((_, j) => i !== j) })
              }}
            >
              삭제
            </button>
          </Row>
        ))}
        <form
          className="template-form"
          onSubmit={(e) => {
            e.preventDefault()
            const form = e.currentTarget,
              data = new FormData(form),
              name = String(data.get('name')).trim(),
              text = String(data.get('text')).trim()
            if (/[\s/]/.test(name)) return say('명령 이름에서 공백과 /를 제거하세요.')
            if (!name || !text || d.templates.some((t) => t.name === name))
              return say('이름과 내용을 입력하고 중복 이름을 확인하세요.')
            if (configure({ templates: [...d.templates, { name, text }] })) {
              form.reset()
              say('저장했습니다.')
            } else say('최대 50개까지 저장할 수 있습니다.')
          }}
        >
          <input name="name" aria-label="빠른 명령 이름" placeholder="명령 이름" maxLength={36} required />
          <textarea
            name="text"
            aria-label="명령 내용"
            placeholder="반복해서 사용할 요청"
            maxLength={6000}
            required
          />
          <button>명령 추가</button>
          <small role="status">{note}</small>
        </form>
      </section>
    </>
  )
}
export function NotificationsPage() {
  const d = useDevice(),
    { state } = useOrbit()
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
  return (
    <>
      <section>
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
            hint="이 Mac의 호스트가 실행 중일 때만 동작합니다. 대화 내용은 표시하지 않습니다."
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
        <Check
          field="muteHidden"
          title="숨긴 프로젝트 알림 끄기"
          hint="사이드바에서 숨긴 프로젝트에만 적용합니다."
        />
        <Check field="focusMute" title="현재 보고 있는 대화 알림 끄기" />
        <Check field="sound" title="알림음" />
        <Check
          field="preview"
          title="알림에 대화 이름과 요청 표시"
          hint="잠금 화면에서도 내용이 보일 수 있습니다."
        />
        <Check
          field="badge"
          title="Dock에 읽지 않은 항목 수 표시"
          hint="Mac 앱 및 배지를 지원하는 브라우저에서 적용됩니다."
        />
        <Check field="quiet" title="방해금지 시간" hint="기기의 현지 시각을 사용합니다." />
        {d.quiet && (
          <Row title="알림을 끌 시간" hint={d.quietFrom === d.quietTo ? '하루 종일 끕니다.' : undefined}>
            <div className="time-pair">
              <input
                type="time"
                aria-label="방해금지 시작"
                value={d.quietFrom}
                onChange={(e) => configure({ quietFrom: e.target.value })}
              />{' '}
              –{' '}
              <input
                type="time"
                aria-label="방해금지 종료"
                value={d.quietTo}
                onChange={(e) => configure({ quietTo: e.target.value })}
              />
            </div>
          </Row>
        )}
        <div className="actions">
          <small role="status">{note}</small>
          <button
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
        </div>
      </section>
      <section>
        <h2>알림을 받을 때</h2>
        {Object.entries(eventNames).map(([k, title]) => (
          <Toggle
            key={k}
            title={title}
            value={d.events[k] !== false}
            change={(v) => configure({ events: { ...d.events, [k]: v } })}
          />
        ))}
      </section>
      <section>
        <details>
          <summary>프로젝트와 대화별 알림</summary>
          <p className="hint">프로젝트 알림을 끄면 하위 대화도 꺼집니다.</p>
          {state.projects.map((p) => target('project:' + p.id, p.id))}
          {state.threads.filter((t) => !t.archived).map((t) => target('thread:' + t.id, t.name))}
        </details>
      </section>
    </>
  )
}
export function Keyboard() {
  const d = useDevice(),
    [record, start] = useState<Shortcut>(),
    [note, say] = useState('')
  const ids = Object.keys(commands) as Shortcut[]
  return (
    <section>
      <div className="subhead">
        <h2>앱 단축키</h2>
        <button
          onClick={() => {
            configure({ bindings: {} })
            start(undefined)
            say('')
          }}
        >
          기본값 복원
        </button>
      </div>
      <p className="hint">키를 눌러 변경한 다음 ⌘ 또는 Ctrl과 함께 입력하세요. Esc로 취소합니다.</p>
      {ids.map((id) => (
        <Row key={id} title={commands[id][0]}>
          <button
            data-record-key=""
            aria-label={commands[id][0] + ' 키 변경'}
            disabled={!!mac && id === 'settings'}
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
              const conflict = ids.find((k) => k !== id && binding(k) === key)
              if (conflict) return say(commands[conflict][0] + '에 이미 사용 중입니다.')
              if (!/^Mod\+(Shift\+)?(Alt\+)?[A-Z0-9,]$/.test(key) || /^Mod\+[QWRTNXCVZALPHM]$/.test(key))
                return say('기본 편집 키와 시스템 단축키를 제외한 문자나 숫자를 선택하세요.')
              if (configure({ bindings: { ...d.bindings, [id]: key } })) {
                start(undefined)
                say('변경했습니다.')
              }
            }}
          >
            {record === id ? '키 입력…' : keyLabel(binding(id))}
          </button>
        </Row>
      ))}
      <small role="status">{note}</small>
      <Check
        field="terminalKeys"
        title="터미널 안에서는 터미널 키 우선"
        hint="채팅·터미널 전환은 항상 사용할 수 있습니다."
      />
    </section>
  )
}
export function TerminalOptions() {
  const d = useDevice()
  const { policy, save, busy } = useHost()
  return (
    <>
      <TerminalPreferences />
      <section>
        <h2>입력과 스크롤</h2>
        <p className="hint">새 터미널 연결부터 적용합니다.</p>
        <Range title="줄 높이" field="terminalLeading" min={1} max={2} step={0.1} />
        <Range title="최소 색상 대비" field="terminalContrast" min={1} max={7} unit=":1" />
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
        <Row title="단어 구분 문자" hint="두 번 클릭해 선택할 때 적용합니다. 비워 두면 기본값을 사용합니다.">
          <input
            aria-label="단어 구분 문자"
            value={d.wordSeparator}
            maxLength={80}
            onChange={(e) => configure({ wordSeparator: e.target.value })}
          />
        </Row>
        <Choice
          title="호스트 최대 터미널 연결 수"
          hint="모든 기기에 적용합니다. 기존 연결은 닫지 않습니다."
          value={policy.terminalLimit}
          options={Array.from({ length: 32 }, (_, i) => [i + 1, i + 1 + '개'] as const)}
          disabled={busy}
          change={(v) => void save({ terminalLimit: Number(v) })}
        />
        <Check field="pasteLines" title="여러 줄 붙여넣기 전에 확인" />
        <Range title="스크롤 속도" field="scrollSpeed" min={1} max={6} unit="×" />
      </section>
    </>
  )
}
