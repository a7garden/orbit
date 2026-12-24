import { Dropdown } from './dropdown.tsx'
import { useState } from 'react'
import { Download } from 'lucide-react'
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

export function TerminalPreferences() {
  const [style, set] = useState<TerminalStyle>(savedTerminal)
  const [sources, list] = useState<TerminalPreview[]>([])
  const [note, say] = useState('')
  const [checking, wait] = useState(false)
  async function preview() {
    wait(true)
    try {
      const r = await fetch('/api/terminal/styles', { headers: { 'X-Orbit-Client': '1' } })
      if (!r.ok) throw Error()
      const data: TerminalPreview[] = await r.json()
      list(data)
      say(data.length ? '미리 볼 프로필을 선택하세요.' : '가져올 수 있는 Ghostty 또는 Kitty 설정이 없습니다.')
    } catch {
      say('호스트의 터미널 설정을 확인할 수 없습니다.')
    } finally {
      wait(false)
    }
  }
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
    <Group
      title="터미널 모양"
      description="Ghostty와 Kitty의 글꼴과 ANSI 색상을 가져옵니다. Herdr와 Starship은 호스트를 --local-shell로 시작한 뒤 터미널에서 로컬 셸을 열어 사용하세요."
      action={
        <button className="btn-sm" disabled={checking} onClick={preview}>
          <Download />
          기존 설정 가져오기
        </button>
      }
    >
      <div className="settings-card-pad term-pref">
        {sources.length > 0 && (
          <div className="term-import-list">
            {sources.map((s) => (
              <button
                key={s.source}
                type="button"
                className="btn-sm"
                onClick={() => {
                  update(s.style)
                  say(s.source + ' 미리보기 · 저장하기 전에는 적용되지 않습니다.')
                }}
              >
                {s.source}
                {s.theme ? ' · ' + s.theme : ''}
              </button>
            ))}
          </div>
        )}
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
