import type { BrowserState } from '../../shared/browser.ts'

const delays = [500, 1000, 2000, 4000, 8000, 10000, 15000]

export function connectBrowser(
  thread: string,
  onState: (socket: WebSocket, state: BrowserState) => void,
  onFrame: (frame: Blob) => void,
  offline: (message: string, retrying: boolean) => void,
) {
  let socket: WebSocket | undefined
  let timer: ReturnType<typeof setTimeout>
  let attempts = 0
  let connected = false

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
    // A half-open previous connection may still hold the lease until the server's next ping.
    const occupied = code === 1008 && reason === 'occupied'
    const retry = code !== 1000 && (code !== 1008 || (occupied && connected)) && reason !== 'launch'
    if (retry && attempts < delays.length) {
      offline('브라우저에 다시 연결하는 중…', true)
      timer = setTimeout(open, delays[attempts++])
      return
    }
    const message = occupied
      ? '다른 창에서 이 브라우저를 사용 중입니다.'
      : reason === 'launch'
        ? 'Chrome을 시작하지 못했습니다. 호스트의 Chrome 설치와 실행 상태를 확인하세요.'
        : code === 1000
          ? '브라우저 세션이 종료됐습니다.'
          : '브라우저에 연결할 수 없습니다. 네트워크와 호스트 상태를 확인하세요.'
    offline(message, false)
  }

  function open() {
    const ws = new WebSocket('/api/browser/' + thread)
    socket = ws
    let state: BrowserState | undefined
    let frame = false
    let readyAt: number | undefined
    function end(code: number, reason: string) {
      if (readyAt !== undefined && Date.now() - readyAt >= 10000) attempts = 0
      lost(code, reason)
    }
    const timeout = () => end(1006, '')
    // A static page can go indefinitely without a frame. Require the first one,
    // then probe the transport rather than treating a quiet page as a failure.
    timer = setTimeout(timeout, 30000)
    function probe() {
      if (ws.readyState === WebSocket.OPEN) ws.send('ping')
      timer = setTimeout(timeout, 15000)
    }
    ws.onclose = (event) => end(event.code, event.reason)
    ws.onmessage = (event) => {
      const data = event.data
      if (typeof data !== 'string') {
        frame = true
        onFrame(data)
      } else if (data !== 'pong') {
        state = JSON.parse(data) as BrowserState
      }
      if (!frame || !state) return
      if (readyAt === undefined) {
        connected = true
        readyAt = Date.now()
        onState(ws, state)
      } else if (typeof data === 'string' && data !== 'pong') onState(ws, state)
      clearTimeout(timer)
      timer = setTimeout(probe, 20000)
    }
  }
  open()
  return release
}
