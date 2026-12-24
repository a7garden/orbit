import { useOrbit } from '../../web/ui.tsx'
import { codingTools } from '../../shared/plugin-host.ts'
import { engineNames, forThread, type EngineId } from '../../shared/preferences.ts'
import { askConfirm } from '../../web/confirm.ts'
import { useEffect, useRef, useState } from 'react'
import { Copy, Power, Search } from 'lucide-react'
import { SearchAddon } from '@xterm/addon-search'
import { openMenu } from '../../web/context-menu.tsx'
import { terminalCopy } from '../../shared/terminal-style.ts'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'

import { openAs, currentDevice, consumeAgent, wantsAgent } from '../../web/preferences.ts'
import { consumeShell, wantsShell, requestedShellTab, clearShellTab } from '../../web/preferences.ts'
import { savedTerminal, fontStack } from '../../web/terminal-settings.tsx'
type Props = { id: string; close?: () => void }
export default function Console(props: Props) {
  const { tool, state } = useOrbit()
  if (tool === 'shell') return <ShellTab {...props} />
  const thread = state.threads.find((t) => t.id === props.id)
  if (!thread) return null
  const policy = forThread(state, thread)
  if (thread.kind === 'room' || policy.engine === 'orbit') return <ConnectedConsole {...props} />
  return (
    <AgentTab
      key={props.id + policy.engine}
      {...props}
      engine={policy.engine}
      allowed={policy.tools.length === codingTools.length}
    />
  )
}

function AgentTab({
  engine,
  allowed,
  ...props
}: Props & { engine: Exclude<EngineId, 'orbit'>; allowed: boolean }) {
  const { state, go } = useOrbit()
  const { id } = props
  const name = engineNames[engine]
  const blocked = !allowed
    ? '코딩 도구가 제한된 대화에서는 외부 CLI를 실행할 수 없습니다.'
    : location.hostname !== '127.0.0.1' ||
        state.mode !== 'pi' ||
        !(state.tools?.localShell || state.tools?.canEnableShell)
      ? 'CLI를 실행하려면 이 컴퓨터의 Pi 호스트에 직접 연결하세요.'
      : !state.tools?.localShell
        ? '로컬 셸이 꺼져 있습니다.'
        : !state.tools.engines?.includes(engine)
          ? name + ' 실행 파일을 찾지 못했습니다.'
          : ''
  const [active, start] = useState(() => wantsAgent(id))
  useEffect(() => {
    if (blocked) start(false)
    function open() {
      if (!wantsAgent(id)) return
      consumeAgent(id)
      consumeShell(id)
      start(!blocked)
    }
    open()
    window.addEventListener('orbit-terminal-open', open)
    return () => window.removeEventListener('orbit-terminal-open', open)
  }, [id, blocked])
  if (blocked || !active)
    return (
      <div className="empty">
        <p>{blocked || 'CLI는 Orbit 채팅과 별도 세션으로 시작합니다.'}</p>
        {!blocked && <button onClick={() => start(true)}>{name} 실행</button>}
        {allowed && !state.tools?.localShell && state.tools?.canEnableShell && (
          <button onClick={() => go('settings', 'terminal')}>로컬 셸 설정</button>
        )}
      </div>
    )
  return <ConnectedConsole {...props} agent={engine} />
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
function ConnectedConsole({
  id,
  close,
  shellOnly = false,
  agent,
}: Props & { shellOnly?: boolean; agent?: EngineId }) {
  const element = useRef<HTMLDivElement>(null)
  const { state, go } = useOrbit()
  const [forked, fork] = useState(false)
  const thread = state.threads.find((t) => t.id === id)
  const enabled =
    !shellOnly &&
    !agent &&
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
      if (shellOnly || agent) return
      consumeAgent(id)
      if (!wantsShell(id)) return
      consumeShell(id)
      if (enabled) selectShell(id)
    }
    open()
    window.addEventListener('orbit-terminal-open', open)
    return () => window.removeEventListener('orbit-terminal-open', open)
  }, [id, enabled, shellOnly, agent])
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
          ...(selected
            ? ([
                ['복사', () => copy(selected)],
                [
                  '채팅 초안에 추가',
                  () => {
                    if (selected.length > 24000) {
                      say('선택한 텍스트를 24,000자 이내로 줄이세요.')
                      return
                    }
                    openAs(id, 'chat')
                    go('thread', id)
                    window.dispatchEvent(new CustomEvent('orbit-terminal-text', { detail: { id, selected } }))
                  },
                ],
              ] as [string, () => void][])
            : []),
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
    const url =
      '/api/console/' + id + (agent ? '?agent=' + agent + (forked ? '&fork' : '') : shell ? '?shell' : '')
    const lease = shell || agent ? crypto.randomUUID() : undefined
    let socket: WebSocket
    let timer: number | undefined
    let disconnectedAt = 0
    let retries = 0
    const resize = () => {
      if (!host.clientWidth || !host.clientHeight) return
      fit.fit()
      if (socket?.readyState === WebSocket.OPEN)
        socket.send(JSON.stringify({ cols: term.cols, rows: term.rows }))
    }
    const observer = new ResizeObserver(resize)
    observer.observe(host)
    function connect(resume = false) {
      const peer = lease
        ? new WebSocket(url, 'orbit-pty-' + (resume ? 'resume' : 'start') + '-' + lease)
        : new WebSocket(url)
      socket = peer
      peer.binaryType = 'arraybuffer'
      let opened = false
      peer.onopen = () => {
        opened = true
        say('')
        resize()
        if (!resume && !host.closest('[hidden], .ws-surface:not(.focused)')) term.focus()
      }
      peer.onmessage = (e) => {
        retries = 0
        disconnectedAt = 0
        term.write(new Uint8Array(e.data))
      }
      peer.onclose = (e) => {
        if (lease && (opened || resume) && e.code === 1006) {
          disconnectedAt ||= Date.now()
          if (Date.now() - disconnectedAt < 24000) {
            say('터미널에 다시 연결하는 중…')
            timer = window.setTimeout(() => connect(true), Math.min(4000, 500 * 2 ** retries++))
            return
          }
        }
        say('')
        end(
          e.code === 1013
            ? '호스트의 터미널 연결 수 한도에 도달했습니다.'
            : resume && e.code !== 1000
              ? '기존 터미널에 다시 연결하지 못했습니다. 새로 실행하기 전에 작업 상태를 확인하세요.'
              : agent && e.code !== 1000
                ? engineNames[agent] + ' 연결이 끊겼습니다. 설치 상태와 프로젝트 권한을 확인하세요.'
                : '터미널 연결이 종료됐습니다.',
        )
      }
    }
    connect()
    term.onData((input) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(new TextEncoder().encode(input))
    })
    return () => {
      host.removeEventListener('paste', checkPaste, true)
      host.removeEventListener('contextmenu', paste, true)
      terminal.current = null
      search.current = null
      observer.disconnect()
      window.clearTimeout(timer)
      socket.onopen = null
      socket.onclose = null
      socket.onmessage = null
      socket.close(1000)
      term.dispose()
    }
  }, [id, epoch, shell, agent, forked])
  return (
    <div className="console-view">
      <header className="console-toolbar">
        <div className="console-actions">
          {agent && (
            <span>
              {engineNames[agent]} · {forked ? '채팅에서 분기' : '별도 세션'}
            </span>
          )}
          {agent && !forked && thread?.cliFork && (
            <button
              onClick={async () => {
                if (
                  await askConfirm(
                    '이 터미널의 현재 프로세스를 종료하고 마지막으로 완료된 채팅의 복사본에서 시작할까요? 채팅 원본은 바뀌지 않습니다.',
                  )
                ) {
                  end('')
                  say('')
                  fork(true)
                }
              }}
            >
              채팅에서 분기
            </button>
          )}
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
            <span>{agent ? 'Orbit 세션 ID' : '세션 ID'}</span>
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
            {agent ? engineNames[agent] + ' 새로 실행' : '새 터미널 열기'}
          </button>
        </div>
      )}
    </div>
  )
}
