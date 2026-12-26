import { locale } from './locale.ts'
import { palettesFor, resolvePalette } from './themes.ts'
import { Dropdown } from './dropdown.tsx'
import { useEffect, useRef, useState } from 'react'
import {
  AppWindow,
  Check,
  Globe,
  Copy,
  ExternalLink,
  FolderOpen,
  Laptop,
  Moon,
  MousePointer2,
  RefreshCw,
  Sun,
  Terminal,
} from 'lucide-react'
import { useOrbit } from './ui.tsx'

type Action =
  | { confirmClose: boolean }
  | { backgroundAlerts: string }
  | { badge: number }
  | {
      notify: {
        title: string
        body: string
        sound: boolean
        thread?: string
        run?: string
        approval?: boolean
      }
    }
  | { exportConversation: string }
  | 'request-notifications'
  | 'revision'
  | 'apply-update'
  | 'folder'
  | 'pick-app'
  | 'accessibility'
  | 'screen'
  | 'driver'
  | { language: string }
  | { grips: number[][]; viewport: number }
type Bridge = { postMessage: (action: Action) => Promise<unknown> }
export const mac = (window as Window & { webkit?: { messageHandlers?: { orbitMac?: Bridge } } }).webkit
  ?.messageHandlers?.orbitMac
if (mac) document.documentElement.classList.add('native')
const local =
  location.hostname === '127.0.0.1' && /Macintosh/.test(navigator.userAgent) && !navigator.maxTouchPoints

export function preference(key: string, value?: string) {
  try {
    if (value !== undefined) localStorage.setItem('orbit.' + key, value)
    return localStorage.getItem('orbit.' + key)
  } catch {
    return null
  }
}
function applyTheme(theme: string | null) {
  const root = document.documentElement
  const base =
    theme === 'light' || theme === 'dark'
      ? theme
      : matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
  const palette = resolvePalette(base, preference('palette:' + base))
  root.dataset.theme = base
  root.dataset.palette = palette.id
  for (const [name, color] of Object.entries(palette.colors)) root.style.setProperty('--' + name, color)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palette.colors.rail)
}
applyTheme(preference('theme'))
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(preference('theme')))

export function Appearance() {
  const [theme, set] = useState(preference('theme') || 'system')
  const [palettes, update] = useState(() => ({
    light: resolvePalette('light', preference('palette:light')),
    dark: resolvePalette('dark', preference('palette:dark')),
  }))
  return (
    <div className="appearance-settings">
      <div className="appearance">
        <b>화면 모드</b>
        <div className="segment" role="group" aria-label="화면 모드">
          {(
            [
              ['system', '시스템', Laptop],
              ['light', '라이트', Sun],
              ['dark', '다크', Moon],
            ] as const
          ).map(([id, label, Symbol]) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === theme}
              onClick={() => {
                set(id)
                applyTheme(id)
                preference('theme', id)
              }}
            >
              <Symbol />
              {label}
            </button>
          ))}
        </div>
      </div>
      {(['light', 'dark'] as const).map((base) => (
        <label className="palette-option" key={base}>
          {base === 'light' ? '라이트' : '다크'} 테마
          <span className="palette-sample" aria-hidden="true">
            <i style={{ background: palettes[base].colors.rail }} />
            <i style={{ background: palettes[base].colors.ink }} />
            <i style={{ background: palettes[base].colors.primary }} />
          </span>
          <Dropdown
            value={palettes[base].id}
            onChange={(e) => {
              const value = e.target.value
              preference('palette:' + base, value)
              update({ ...palettes, [base]: resolvePalette(base, value) })
              applyTheme(theme)
            }}
          >
            {palettesFor(base).map(({ id, title }) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </Dropdown>
        </label>
      ))}
    </div>
  )
}
export const windowsApp = (
  window as Window & {
    orbitWindows?: {
      language?(code: string): Promise<void>
      folder(): Promise<string | undefined>
      target(): Promise<string | undefined>
      update(): Promise<string>
      version: string
    }
  }
).orbitWindows
void mac?.postMessage({ language: locale }).catch(() => {})
void windowsApp?.language?.(locale).catch(() => {})
export function FolderPicker({ onPick }: { onPick: (folder: string) => void }) {
  const [error, warn] = useState(false)
  if (!mac && !windowsApp) return null
  return (
    <>
      <button
        type="button"
        onClick={async () => {
          warn(false)
          try {
            const path = windowsApp ? await windowsApp.folder() : await mac?.postMessage('folder')
            if (typeof path === 'string') onPick(path)
          } catch {
            warn(true)
          }
        }}
      >
        <FolderOpen />
        폴더 선택
      </button>
      {error && <small role="alert">경로를 직접 입력하세요.</small>}
    </>
  )
}

export function Environment() {
  const { state } = useOrbit()
  const pi = state.mode === 'pi'
  return (
    <div className="device-list">
      <div>
        <Terminal />
        <div>
          <b>{pi ? '호스트의 Pi' : state.mode === 'offline' ? '관리 전용' : '미리보기'}</b>
          <small>
            {pi
              ? '기존 로그인과 기본 모델을 그대로 사용합니다.'
              : state.mode === 'preview'
                ? '임시 데이터와 테스트 모델을 사용합니다.'
                : 'Pi를 연결하면 대화와 자동화를 실행할 수 있습니다.'}
          </small>
        </div>
        <span>{pi ? '로컬 실행' : state.mode === 'preview' ? '미리보기' : '연결 안 됨'}</span>
      </div>
      <div>
        <Globe />
        <div>
          <b>Chrome</b>
          <small>대화마다 별도의 브라우저를 사용합니다.</small>
        </div>
        <span>{state.tools?.chrome ? '설치됨' : '설치 필요'}</span>
      </div>
    </div>
  )
}

export function Access() {
  const { state } = useOrbit()
  const info = state.tools
  const [message, notify] = useState('')
  const [checking, set] = useState(false)
  const inProgress = useRef(false)
  async function refresh(manual = false) {
    if (inProgress.current) return
    inProgress.current = true
    set(true)
    try {
      const response = await fetch('/api/tools/refresh', {
        method: 'POST',
        headers: { 'X-Orbit-Client': '1' },
      })
      if (!response.ok) throw Error()
      const result = await response.json()
      notify(
        result.platform === 'win32'
          ? result.cuaReady
            ? '드라이버를 확인했습니다.'
            : '드라이버를 찾지 못했습니다.'
          : result.cuaReady
            ? '두 권한을 모두 확인했습니다.'
            : manual
              ? '상태를 다시 확인했습니다.'
              : '',
      )
    } catch {
      notify('호스트에 연결할 수 없습니다. 잠시 후 다시 확인하세요.')
    } finally {
      set(false)
      inProgress.current = false
    }
  }
  useEffect(() => {
    const check = () => {
      if (!document.hidden) void refresh()
    }
    check()
    window.addEventListener('focus', check)
    window.addEventListener('orbit-active', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.removeEventListener('focus', check)
      window.removeEventListener('orbit-active', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  async function open(item: 'accessibility' | 'screen' | 'driver') {
    try {
      if (mac) {
        if ((await mac.postMessage(item)) !== true) throw Error()
      } else if (local && item !== 'driver')
        location.href =
          'x-apple.systempreferences:com.apple.preference.security?Privacy_' +
          (item === 'screen' ? 'ScreenCapture' : 'Accessibility')
      else throw Error()
    } catch {
      notify('Mac의 시스템 설정 → 개인정보 보호 및 보안에서 직접 열어 주세요.')
    }
  }
  if (info?.platform === 'win32')
    return (
      <div className="access">
        <p>
          {info.cuaReady
            ? 'Cua Driver ' + info.cua + ' 감지됨'
            : 'Windows에 Cua Driver를 설치하고 Orbit을 완전히 종료한 뒤 다시 여세요.'}
        </p>
        <small>로그인한 데스크톱에서 일반 권한으로 연 앱만 지정하세요.</small>
        <button type="button" disabled={checking} onClick={() => void refresh(true)}>
          다시 확인
        </button>
        <small role="status">{message}</small>
      </div>
    )
  return (
    <div className="access">
      <div className="device-list">
        {(
          [
            ['accessibility', '손쉬운 사용', '지정한 앱에서 클릭하고 입력합니다.', MousePointer2],
            ['screen', '화면 및 시스템 오디오 녹음', '작업할 창의 화면을 확인합니다.', AppWindow],
          ] as const
        ).map(([id, title, desc, Symbol]) => (
          <div key={id}>
            <Symbol />
            <div>
              <b>{title}</b>
              <small>{desc}</small>
            </div>
            {info?.[id] === true ? (
              <span className="granted">
                <Check />
                허용됨
              </span>
            ) : info?.cua && (mac || local) ? (
              <button type="button" aria-label={title + ' 설정 열기'} onClick={() => open(id)}>
                설정 열기
                <ExternalLink />
              </button>
            ) : (
              <span>{info?.[id] === false ? '허용 필요' : '확인 불가'}</span>
            )}
          </div>
        ))}
      </div>
      {!info?.cua ? (
        <p>Cua Driver를 찾지 못했습니다. Mac에 설치한 뒤 다시 확인하세요.</p>
      ) : (
        !info.cuaReady && (
          <p>
            {!mac && !local ? '호스트 Mac의 시스템 설정 → 개인정보 보호 및 보안에서 ' : '설정을 열고 '}
            <strong>Cua Driver</strong>를 켜세요. 목록에 없다면{' '}
            {mac ? '안내 창의 앱 아이콘을 목록에 끌어 놓거나 ' : ''}+ 버튼으로 응용 프로그램의 CuaDriver.app을
            추가하세요.
          </p>
        )
      )}
      <div className="device-actions">
        {mac && info?.cua && !info.cuaReady && (
          <button className="plain" type="button" onClick={() => open('driver')}>
            <FolderOpen />
            Finder에서 보기
          </button>
        )}
        <button type="button" className="plain" disabled={checking} onClick={() => refresh(true)}>
          <RefreshCw className={checking ? 'spin' : ''} />
          권한 다시 확인
        </button>
      </div>
      <small role="status">{message}</small>
    </div>
  )
}

export function Remote() {
  const { state } = useOrbit()
  const [label, set] = useState('주소 복사')
  const input = useRef<HTMLInputElement>(null)
  const url = state.webUrl ?? state.serveUrl
  return (
    <section>
      <h2>다른 기기에서 접속</h2>
      {url ? (
        <>
          <p className="hint">
            {state.webUrl
              ? '아래 주소에서 Cloudflare Access로 본인 인증을 하세요.'
              : '같은 계정으로 Tailscale에 연결한 기기에서 아래 주소를 여세요.'}
          </p>
          <div className="folder-field">
            <input
              ref={input}
              readOnly
              aria-label={state.webUrl ? '웹 주소' : 'Tailscale 주소'}
              value={url}
              onFocus={(e) => e.currentTarget.select()}
            />
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url)
                  set('복사됨')
                } catch {
                  input.current?.select()
                  set('직접 복사')
                }
              }}
            >
              <Copy />
              {label}
            </button>
          </div>
        </>
      ) : (
        <p className="hint">현재 이 Mac에서만 접속할 수 있습니다.</p>
      )}
    </section>
  )
}
