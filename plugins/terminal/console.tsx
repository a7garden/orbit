import { useEffect, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'

import { savedTerminal, fontStack } from '../../web/terminal-settings.tsx'
export default function Console({ id }: { id: string }) {
  const element = useRef<HTMLDivElement>(null)
  const [closed, end] = useState(false)
  const [epoch, set] = useState(0)
  useEffect(() => {
    const host = element.current!
    const style = savedTerminal()
    const term = new Terminal({
      fontSize: style.size,
      cursorStyle: style.shape,
      lineHeight: 1.3,
      fontFamily: fontStack(style.font),
      scrollback: style.scrollback,
      allowProposedApi: false,
      theme: { background: style.background, foreground: style.foreground, cursor: style.cursor },
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(host)
    const socket = new WebSocket('/api/console/' + id)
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
      term.focus()
    }
    socket.onmessage = (e) => term.write(new Uint8Array(e.data))
    socket.onclose = () => end(true)
    term.onData((input) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(new TextEncoder().encode(input))
    })
    return () => {
      observer.disconnect()
      socket.onclose = null
      socket.onmessage = null
      socket.close()
      term.dispose()
    }
  }, [id, epoch])
  return (
    <div className="console-view">
      <div ref={element} />
      {closed && (
        <button
          onClick={() => {
            end(false)
            set((x) => x + 1)
          }}
        >
          터미널 다시 연결
        </button>
      )}
    </div>
  )
}
