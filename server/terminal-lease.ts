import { EventEmitter } from 'node:events'
import { WebSocket } from 'ws'

// One live local PTY, one client. Hold output only during a transport loss;
// neither keystrokes nor terminal history are replayed to a new tab.
export class TerminalLease extends EventEmitter {
  #peer?: WebSocket
  #timer?: NodeJS.Timeout
  #pending: Uint8Array[] = []
  #bytes = 0
  #closed = false
  scope: string
  constructor(scope: string, peer: WebSocket) {
    super()
    this.scope = scope
    this.attach(scope, peer)
  }
  attach(scope: string, peer: WebSocket) {
    if (this.#closed || this.#peer || scope !== this.scope) return false
    clearTimeout(this.#timer)
    this.#peer = peer
    peer.on('message', (data, binary) => {
      if (this.#peer === peer) this.emit('message', data, binary)
    })
    peer.once('close', (code) => {
      if (this.#peer !== peer) return
      this.#peer = undefined
      if (code !== 1006) this.close()
      else this.#timer = setTimeout(() => this.close(), 30_000).unref()
    })
    for (const chunk of this.#pending) peer.send(chunk, { binary: true })
    this.#pending = []
    this.#bytes = 0
    return true
  }
  get readyState() {
    return this.#closed ? WebSocket.CLOSED : WebSocket.OPEN
  }
  send(bytes: Uint8Array, options: { binary: boolean }) {
    if (this.#closed) return
    if (this.#peer?.readyState === WebSocket.OPEN) this.#peer.send(bytes, options)
    else if (this.#bytes + bytes.byteLength <= 1024 * 1024 && this.#pending.length < 4096) {
      this.#pending.push(Uint8Array.from(bytes))
      this.#bytes += bytes.byteLength
    } else this.close(1009)
  }
  close(code = 1000) {
    if (this.#closed) return
    this.#closed = true
    clearTimeout(this.#timer)
    this.#peer?.close(code)
    this.#peer = undefined
    this.#pending = []
    this.emit('close')
  }
}
