import { Dropdown } from './dropdown.tsx'
import { useEffect, useState } from 'react'
import { askConfirm } from './confirm.ts'
import { binding, commands, configure, keyLabel, useDevice, type Shortcut } from './preferences.ts'
import type { TerminalImport, PaneCommand } from '../shared/terminal-import.ts'
import {
  terminalDefault,
  terminalStyle,
  type TerminalPreview,
  type TerminalStyle,
} from '../shared/terminal-style.ts'
import { preference } from './device.tsx'
import { Group } from '../plugins/preferences/controls.tsx'

export function savedTerminal() {
  try {
    return terminalStyle.parse(JSON.parse(preference('terminalStyle') || ''))
  } catch {
    return terminalDefault
  }
}
export const fontStack = (font: string) =>
  '"' + font + '", "Symbols Nerd Font Mono", ui-monospace, Menlo, Consolas, monospace'

export async function setShellAccess(mode: 'on' | 'off') {
  const r = await fetch('/api/terminal/shell/' + mode, {
    method: 'POST',
    headers: { 'X-Orbit-Client': '1', 'X-Orbit-Confirm': 'shell-' + mode },
  })
  if (!r.ok || (await r.json()).enabled !== (mode === 'on')) throw Error()
}

export function TerminalImports({ preview }: { preview?: (s: TerminalPreview) => void }) {
  const [data, set] = useState<TerminalImport>()
  const [status, say] = useState('')
  const [busy, wait] = useState(false)
  const device = useDevice()
  const [retry, scan] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/terminal/profiles', { headers: { 'X-Orbit-Client': '1' }, signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw Error()
        return r.json()
      })
      .then((result) => {
        if (!controller.signal.aborted) set(result)
      })
      .catch(() => {
        if (!controller.signal.aborted) say('터미널 설정을 확인하지 못했습니다.')
      })
    return () => controller.abort()
  }, [retry])
  if (!data)
    return (
      <div role="status">
        {status || '터미널 설정을 찾고 있습니다…'}
        {status && (
          <button
            className="btn-sm"
            onClick={() => {
              say('')
              scan(retry + 1)
            }}
          >
            다시 확인
          </button>
        )}
      </div>
    )
  const keys = Object.keys(data.herdr) as PaneCommand[]
  const active = device.shellDefault && data.shell !== 'off'
  const canShell = data.shell !== 'unavailable'
  if (!preview && !data.styles.length && !keys.length && !canShell) return null
  function apply(s: TerminalPreview) {
    if (preview) return preview(s)
    const json = JSON.stringify(terminalStyle.parse({ ...savedTerminal(), ...s.style }))
    say(
      preference('terminalStyle', json) === json
        ? s.source + ' 모양을 적용했습니다.'
        : '이 기기에 저장할 수 없습니다.',
    )
  }
  async function toggle(shell: TerminalImport['shell'], disable = active) {
    wait(true)
    try {
      if (
        !disable &&
        !(await askConfirm(
          '새 터미널에서 이 컴퓨터의 셸을 사용할까요? 프로젝트의 시작 훅과 셸 프로필이 실행될 수 있습니다. 입력한 명령은 봇 승인 없이 실행됩니다.',
        ))
      )
        return
      const mode = disable ? 'off' : 'on'
      if (shell !== 'flag') {
        await setShellAccess(mode)
        set((prev) => prev && { ...prev, shell: mode })
      }
      if (!configure({ shellDefault: !disable })) throw Error()
      say(disable ? '대화 터미널을 열면 Orbit 대화로 시작합니다.' : '새 터미널에서 셸 프로필을 불러옵니다.')
    } catch {
      say('셸 설정을 저장하지 못했습니다.')
    } finally {
      wait(false)
    }
  }
  const bindings = { ...device.bindings }
  const available = keys.filter((id) => {
    const key = data.herdr[id]!.replace(/^Ctrl\+/, /Mac/.test(navigator.platform) ? 'Ctrl+' : 'Mod+')
    if (
      binding(id) ||
      (Object.keys(commands) as Shortcut[]).some((k) => (bindings[k] ?? commands[k][1]) === key)
    )
      return false
    bindings[id] = key
    return true
  })
  return (
    <div className="terminal-imports">
      {data.styles.map((s) => (
        <div key={s.source}>
          <span>
            {s.source} 설정 감지됨
            <small>
              {[s.style.font, s.style.size && s.style.size + 'px', s.theme, s.style.ansi && 'ANSI 색상']
                .filter(Boolean)
                .join(' · ') || '터미널 모양'}
            </small>
          </span>
          <button type="button" className="btn-sm" onClick={() => apply(s)}>
            {preview ? '미리 보기' : '가져오기'}
          </button>
        </div>
      ))}
      {canShell && (
        <div>
          <span>
            로컬 셸{data.prompt ? ' · ' + data.prompt : ''}
            <small>
              {active
                ? '대화 터미널에서도 셸을 엽니다.'
                : data.shell === 'off'
                  ? '프로젝트 폴더에서 명령을 실행합니다.'
                  : '프로젝트 터미널에서 셸을 사용할 수 있습니다.'}
            </small>
          </span>
          <button type="button" disabled={busy} className="btn-sm" onClick={() => void toggle(data.shell)}>
            {active ? '사용 중지' : data.shell === 'off' ? '사용하기' : '대화에도 사용'}
          </button>
        </div>
      )}
      {!active && data.shell === 'on' && (
        <div>
          <span>이 호스트의 로컬 셸 권한</span>
          <button type="button" disabled={busy} className="btn-sm" onClick={() => void toggle('on', true)}>
            사용 중지
          </button>
        </div>
      )}
      {!!keys.length && (
        <div>
          <span>
            Herdr 단축키 감지됨
            <small>
              {available.length
                ? '분할 창 이동 · ' + available.map((k) => keyLabel(bindings[k])).join(' · ')
                : '모든 키가 이미 지정되어 있습니다.'}
            </small>
          </span>
          {!!available.length && (
            <button
              type="button"
              className="btn-sm"
              onClick={() => {
                if (configure({ bindings }))
                  say('분할 창 이동 단축키 ' + available.length + '개를 가져왔습니다.')
              }}
            >
              {available.length}개 가져오기
            </button>
          )}
        </div>
      )}
      {status && <small role="status">{status}</small>}
    </div>
  )
}

export function TerminalPreferences() {
  const [style, set] = useState<TerminalStyle>(savedTerminal)
  const [note, say] = useState('')
  function update(patch: Partial<TerminalStyle>) {
    set({ ...style, ...patch })
    say('')
  }
  function save() {
    const checked = terminalStyle.safeParse(style)
    if (!checked.success) {
      say('글꼴 이름, 크기(9~30), 기록 줄 수(100~50,000)를 확인하세요.')
      return
    }
    const json = JSON.stringify(checked.data)
    preference('terminalStyle', json)
    say(
      preference('terminalStyle') === json
        ? '이 기기에 저장했습니다. 다음에 터미널을 열 때 적용됩니다.'
        : '이 기기에 저장할 수 없습니다.',
    )
  }
  return (
    <Group title="터미널 모양과 프롬프트">
      <div className="settings-card-pad term-pref">
        <TerminalImports
          preview={(s) => {
            update(s.style)
            say(s.source + ' 미리보기 · 저장하면 새 터미널에 적용됩니다.')
          }}
        />
        <div
          className="terminal-sample"
          style={{
            fontFamily: fontStack(style.font),
            fontSize: Math.min(30, Math.max(9, style.size)),
            backgroundColor: style.background,
            color: style.foreground,
          }}
        >
          orbit / Pi
          <br />› 안녕하세요 <i className={style.shape} style={{ backgroundColor: style.cursor }} />
        </div>
        <div className="term-fields">
          <label>
            글꼴
            <input value={style.font} onChange={(e) => update({ font: e.target.value })} maxLength={96} />
          </label>
          <label>
            크기
            <input
              type="number"
              min={9}
              max={30}
              value={style.size || ''}
              onChange={(e) => update({ size: Number(e.target.value) })}
            />
          </label>
          <label>
            커서
            <Dropdown
              value={style.shape}
              onChange={(e) => update({ shape: e.target.value as TerminalStyle['shape'] })}
            >
              <option value="bar">세로선</option>
              <option value="block">블록</option>
              <option value="underline">밑줄</option>
            </Dropdown>
          </label>
          <label>
            기록 줄 수
            <input
              type="number"
              min={100}
              max={50000}
              value={style.scrollback || ''}
              onChange={(e) => update({ scrollback: Number(e.target.value) })}
            />
          </label>
        </div>
        <div className="term-colors">
          {(['background', 'foreground', 'cursor'] as const).map((k, i) => (
            <label key={k}>
              {['배경', '글자', '커서'][i]}
              <input type="color" value={style[k]} onChange={(e) => update({ [k]: e.target.value })} />
            </label>
          ))}
        </div>
        <div className="actions">
          {note && <small role="status">{note}</small>}
          <button className="btn-sm" onClick={() => update(terminalDefault)}>
            기본값
          </button>
          <button className="primary btn-sm" onClick={save}>
            저장
          </button>
        </div>
      </div>
    </Group>
  )
}
