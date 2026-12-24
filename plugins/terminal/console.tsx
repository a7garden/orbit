import { useOrbit } from '../../web/ui.tsx'
import { forThread } from '../../shared/preferences.ts'
import { askConfirm } from '../../web/confirm.ts'
import { useEffect, useRef, useState } from 'react'
import { Copy, Power, Search } from 'lucide-react'
import { SearchAddon } from '@xterm/addon-search'
import { openMenu } from '../../web/context-menu.tsx'
import { terminalCopy } from '../../shared/terminal-style.ts'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'

import { currentDevice } from '../../web/preferences.ts'
import { consumeShell, wantsShell, requestedShellTab, clearShellTab } from '../../web/preferences.ts'
import { savedTerminal, fontStack } from '../../web/terminal-settings.tsx'
type Props = { id: string; close?: () => void }
export default function Console(props: Props) {
  const { tool } = useOrbit()
  return tool === 'shell' ? <ShellTab {...props} /> : <ConnectedConsole {...props} />
}
function ShellTab({ id, close }: Props) {
  const { state, go } = useOrbit()
  const thread = state.threads.find((t) => t.id === id)
  const allowed =
    thread?.kind === 'project' &&
    forThread(state, thread).tools.includes('bash') &&
    state.tools?.localShell &&
    location.hostname === '127.0.0.1'
  const [active, start] = useState(() => requestedShellTab(id))
  useEffect(() => {
    function open() {
      if (!requestedShellTab(id)) return
      clearShellTab(id)
      start(true)
    }
    open()
    window.addEventListener('orbit-shell-tab', open)
    return () => window.removeEventListener('orbit-shell-tab', open)
  }, [id])
  if (!allowed || !active)
    return (
      <div className="empty">
        {allowed ? (
          <button onClick={() => start(true)}>로컬 셸 열기</button>
        ) : (
          <button onClick={() => go('settings', 'terminal')}>로컬 셸 권한 확인</button>
        )}
      </div>
    )
  return <ConnectedConsole id={id} close={close} shellOnly />
}
function ConnectedConsole({ id, close, shellOnly = false }: Props & { shellOnly?: boolean }) {
  const element = useRef<HTMLDivElement>(null)
  const { state } = useOrbit()
  const thread = state.threads.find((t) => t.id === id)
  const enabled =
    !shellOnly &&
    !!(
      state.tools?.localShell &&
      location.hostname === '127.0.0.1' &&
      thread &&
      thread.kind !== 'room' &&
      forThread(state, thread).tools.includes('bash')
    )
  const [local, selectShell] = useState<string | undefined>(() =>
    enabled && wantsShell(id) ? id : undefined,
  )
  useEffect(() => {
    function open() {
      if (shellOnly || !wantsShell(id)) return
      consumeShell(id)
      if (enabled) selectShell(id)
    }
    open()
    window.addEventListener('orbit-terminal-open', open)
    return () => window.removeEventListener('orbit-terminal-open', open)
  }, [id, enabled])
  const shell = shellOnly || (enabled && local === id)
  const [closed, end] = useState('')
  const [note, say] = useState('')
  const [searching, show] = useState(false)
  const search = useRef<SearchAddon | null>(null)
  const terminal = useRef<Terminal | null>(null)
  const field = useRef<HTMLInputElement>(null)
  function find(previous = false) {
    const q = field.current?.value
    if (!q) return
    const found = previous ? search.current?.findPrevious(q) : search.current?.findNext(q)
    say(found ? '' : '찾는 글자가 없습니다.')
  }
  const [epoch, set] = useState(0)
  useEffect(() => {
    const host = element.current!
    const style = savedTerminal()
    const options = currentDevice()
    const term = new Terminal({
      cursorBlink: options.blink,
      macOptionIsMeta: options.alt,
      scrollSensitivity: options.scrollSpeed,
      fontSize: style.size,
      cursorStyle: style.shape,
      lineHeight: options.terminalLeading,
      minimumContrastRatio: options.terminalContrast,
      drawBoldTextInBrightColors: options.brightBold,
      scrollOnUserInput: options.scrollInput,
      ...(options.wordSeparator ? { wordSeparator: options.wordSeparator } : {}),
      fontFamily: fontStack(style.font),
      scrollback: style.scrollback,
      allowProposedApi: false,
      theme: {
        ...style.ansi,
        background: style.background,
        foreground: style.foreground,
        cursor: style.cursor,
      },
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(host)
    terminal.current = term
    search.current = new SearchAddon()
    term.loadAddon(search.current)
    function copy(value: string) {
      if (!navigator.clipboard) return say('클립보드에 접근할 수 없습니다.')
      void navigator.clipboard
        .writeText(terminalCopy(value, options.trimCopy))
        .catch(() => say('복사할 수 없습니다.'))
    }
    term.attachCustomKeyEventHandler((e) => {
      if (e.type !== 'keydown' || (!e.metaKey && !(e.ctrlKey && e.shiftKey))) return true
      switch (e.key.toLowerCase()) {
        case 'f':
          show(true)
          field.current?.select()
          break
        case 'a':
          term.selectAll()
          break
        case 'c':
          if (!term.hasSelection()) return true
          copy(term.getSelection())
          break
        default:
          return true
      }
      e.preventDefault()
      e.stopPropagation()
      return false
    })
    if (options.copySelect)
      term.onSelectionChange(() => {
        const selected = term.getSelection()
        if (selected && document.activeElement === term.textarea) copy(selected)
      })
    const needsConfirmation = (value: string) => options.pasteLines && /[\r\n]/.test(value)
    async function sendPaste(value: string) {
      if (
        needsConfirmation(value) &&
        !(await askConfirm(
          shell
            ? '로컬 셸에 여러 줄을 붙여넣을까요? 명령이 즉시 실행될 수 있습니다.'
            : '여러 줄을 터미널에 붙여넣을까요? 줄바꿈마다 메시지가 전송될 수 있습니다.',
        ))
      )
        return
      if (terminal.current === term && host.getClientRects().length) term.paste(value)
    }
    async function paste(e: MouseEvent) {
      if (!options.contextPaste) {
        e.stopImmediatePropagation()
        const selected = term.getSelection()
        return openMenu(e, [
          ...(selected ? [['복사', () => copy(selected)] as [string, () => void]] : []),
          ['붙여넣기', async () => sendPaste(await navigator.clipboard.readText())],
          ['모두 선택', () => term.selectAll()],
          [
            '터미널 찾기',
            () => {
              show(true)
              requestAnimationFrame(() => field.current?.select())
            },
          ],
        ])
      }
      e.preventDefault()
      e.stopImmediatePropagation()
      try {
        await sendPaste(await navigator.clipboard.readText())
      } catch {
        say('클립보드를 읽지 못했습니다. 붙여넣기 단축키를 사용하세요.')
      }
    }
    host.addEventListener('contextmenu', paste, true)
    function checkPaste(e: ClipboardEvent) {
      const value = e.clipboardData?.getData('text')
      if (value && needsConfirmation(value)) {
        e.preventDefault()
        e.stopImmediatePropagation()
        void sendPaste(value)
      }
    }
    host.addEventListener('paste', checkPaste, true)
    const socket = new WebSocket('/api/console/' + id + (shell ? '?shell' : ''))
    socket.binaryType = 'arraybuffer'
    const resize = () => {
      if (!host.clientWidth || !host.clientHeight) return
      fit.fit()
      if (socket.readyState === WebSocket.OPEN)
        socket.send(JSON.stringify({ cols: term.cols, rows: term.rows }))
    }
    const observer = new ResizeObserver(resize)
    observer.observe(host)
    socket.onopen = () => {
      resize()
      if (!host.closest('[hidden], .ws-surface:not(.focused)')) term.focus()
    }
    socket.onmessage = (e) => term.write(new Uint8Array(e.data))
    socket.onclose = (e) =>
      end(e.code === 1013 ? '호스트의 터미널 연결 수 한도에 도달했습니다.' : '터미널 연결이 종료됐습니다.')
    term.onData((input) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(new TextEncoder().encode(input))
    })
    return () => {
      host.removeEventListener('paste', checkPaste, true)
      host.removeEventListener('contextmenu', paste, true)
      terminal.current = null
      search.current = null
      observer.disconnect()
      socket.onclose = null
      socket.onmessage = null
      socket.close()
      term.dispose()
    }
  }, [id, epoch, shell])
  return (
    <div className="console-view">
      <header className="console-toolbar">
        <div className="console-actions">
          {enabled && (
            <button
              type="button"
              className="console-mode"
              aria-pressed={shell}
              onClick={async () => {
                if (
                  !(await askConfirm(
                    shell
                      ? '로컬 셸과 실행 중인 명령을 종료하고 대화로 돌아갈까요?'
                      : '이 컴퓨터의 로그인 셸을 열까요? 프로필을 불러오며 입력한 명령은 봇 승인 없이 직접 실행됩니다.',
                  ))
                )
                  return
                end('')
                say('')
                selectShell(shell ? undefined : id)
              }}
            >
              {shell ? '셸 종료 · 대화로' : '로컬 셸 열기'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              show(!searching)
              requestAnimationFrame(() => field.current?.select())
            }}
          >
            <Search />
            <span>찾기</span>
          </button>
          <button type="button" onClick={() => terminal.current?.selectAll()}>
            모두 선택
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(id)
                say('세션 ID를 복사했습니다.')
              } catch {
                say('복사할 수 없습니다.')
              }
            }}
          >
            <Copy />
            <span>세션 ID</span>
          </button>
        </div>
        {close && (
          <button type="button" className="console-end" title="터미널 연결 종료" onClick={close}>
            <Power />
            <span>연결 종료</span>
          </button>
        )}
      </header>
      {searching && (
        <form
          className="panel-find"
          onSubmit={(e) => {
            e.preventDefault()
            find()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation()
              show(false)
              say('')
              terminal.current?.focus()
            }
          }}
        >
          <input
            ref={field}
            autoFocus
            aria-label="터미널에서 찾기"
            placeholder="터미널 출력 검색…"
            maxLength={180}
          />
          <button type="button" onClick={() => find(true)}>
            이전
          </button>
          <button>다음</button>
          <button
            type="button"
            onClick={() => {
              show(false)
              say('')
              terminal.current?.focus()
            }}
          >
            닫기
          </button>
        </form>
      )}
      {(note || closed) && <small role="status">{closed || note}</small>}
      <div className="console-canvas" ref={element} />
      {closed && (
        <div className="console-reconnect">
          <button
            type="button"
            onClick={() => {
              end('')
              say('')
              set((x) => x + 1)
            }}
          >
            터미널 다시 연결
          </button>
        </div>
      )}
    </div>
  )
}
