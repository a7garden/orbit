import type { BrowserState } from '../../shared/browser.ts'

const delays = [500, 1000, 2000, 4000, 8000, 10000, 15000]
const recoveryWindow = 90000 // Leave time for a manual retry before the two-minute idle cleanup.

export function connectBrowser(
  thread: string,
  onState: (socket: WebSocket, state: BrowserState) => void,
  onFrame: (frame: Blob) => void,
  offline: (message: string, retrying: boolean, clear: boolean) => void,
) {
  let socket: WebSocket | undefined
  let timer: ReturnType<typeof setTimeout>
  let attempts = 0
  let deadline: number | undefined

  function release() {
    clearTimeout(timer)
    if (!socket) return
    socket.onmessage = null
    socket.onclose = null
    socket.close()
    socket = undefined
  }

  function lost(code: number, reason: string) {
    release()
    const clear = code === 1008 || code === 1000 || reason === 'launch'
    deadline ??= Date.now() + recoveryWindow
    const delay = delays[attempts]
    if (!clear && delay !== undefined && Date.now() + delay < deadline) {
      attempts++
      offline(`다시 연결 중 · ${attempts}/${delays.length}`, true, false)
      timer = setTimeout(open, delay)
      return
    }
    const message =
      code === 1008
        ? reason === 'occupied'
          ? '다른 창에서 이 브라우저를 사용 중입니다. 그 창의 브라우저 탭을 닫고 다시 시도하세요.'
          : '지금은 이 브라우저를 열 수 없습니다. 잠시 후 다시 시도하세요.'
        : reason === 'launch'
          ? '브라우저를 열 수 없습니다. 호스트에서 Chrome이 실행되는지 확인하세요.'
          : code === 1000
            ? '브라우저가 닫혔습니다.'
            : reason === 'stream'
              ? '페이지 화면을 불러오지 못했습니다.'
              : '브라우저에 연결할 수 없습니다. 네트워크와 호스트 상태를 확인하세요.'
    offline(message, false, clear)
  }

  function open() {
    const ws = new WebSocket('/api/browser/' + thread)
    socket = ws
    let state: BrowserState | undefined
    let frame: Blob | undefined
    let readyAt: number | undefined
    function end(code: number, reason: string) {
      if (readyAt !== undefined && Date.now() - readyAt >= 10000) attempts = 0
      lost(code, reason)
    }
    const timeout = () => end(1006, state && !frame ? 'stream' : '')
    timer = setTimeout(timeout, deadline === undefined ? 30000 : Math.min(30000, deadline - Date.now()))
    function probe() {
      if (ws.readyState === WebSocket.OPEN) ws.send('ping')
      timer = setTimeout(timeout, 15000)
    }
    ws.onclose = (event) => end(event.code, event.reason)
    ws.onmessage = ({ data }) => {
      const metadata = typeof data === 'string' && data !== 'pong'
      if (metadata) state = JSON.parse(data) as BrowserState
      else if (typeof data !== 'string') frame = data
      // Do not replace a frozen view or enable input until both halves are available.
      if (!frame || !state) return
      if (readyAt === undefined) {
        deadline = undefined
        readyAt = Date.now()
        onFrame(frame)
        onState(ws, state)
      } else if (metadata) {
        onState(ws, state)
        return // Tab metadata alone does not prove that the picture is still updating.
      } else if (data !== 'pong') onFrame(frame)
      clearTimeout(timer)
      timer = setTimeout(probe, 20000)
    }
  }
  open()
  return release
}
