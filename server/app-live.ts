import { z } from 'zod'
import { InputError } from './input-error.ts'
export const liveInput = z.strictObject({
  project: z.string().min(1).max(256),
  target: z.union([z.uuid(), z.literal('home')]),
  release: z.uuid(),
  frame: z.uuid(),
  type: z.enum(['watch', 'set', 'error']),
  value: z.json().optional(),
  visible: z.boolean().optional(),
})
type Input = z.infer<typeof liveInput>
type Frame = {
  value: unknown
  visible: boolean
  since: number
  send: (text: string) => void
  close: () => void
  last: number
}
function key(o: Pick<Input, 'project' | 'target' | 'release'>) {
  return JSON.stringify([o.project, o.target, o.release])
}
export class AppLive {
  #rooms = new Map<string, Map<string, Frame>>()
  #logs = new Map<string, string[]>()
  errors(project: string, target: string, release: string) {
    return this.#logs.get(key({ project, target, release })) ?? []
  }
  connect(input: Input, valid: () => boolean, signal: AbortSignal) {
    const k = key(input)
    const peers = this.#rooms.get(k) ?? new Map<string, Frame>()
    if (!valid()) throw new InputError('앱이 변경됐습니다.')
    if (input.type === 'error') {
      if (typeof input.value !== 'string') throw new InputError('오류 형식을 확인하세요.')
      if (this.#logs.size >= 128) this.#logs.delete(this.#logs.keys().next().value!)
      this.#logs.set(k, [...(this.#logs.get(k) ?? []), input.value.slice(0, 400)].slice(-5))
      return
    }
    const broadcast = () => {
      const data =
        JSON.stringify(
          [...peers].map(([id, p]) => ({ frame: id, value: p.value, since: p.since, visible: p.visible })),
        ) + '\n'
      for (const p of peers.values()) p.send(data)
    }
    if (input.type === 'set') {
      const p = peers.get(input.frame)
      if (!p || Buffer.byteLength(JSON.stringify(input.value ?? null)) > 4096)
        throw new InputError('연결과 데이터 크기를 확인하세요.')
      if (Date.now() - p.last < 75) return
      p.last = Date.now()
      p.visible = input.visible ?? true
      p.value = input.value ?? null
      broadcast()
      return
    }
    if (signal.aborted || peers.size >= 32 || peers.has(input.frame))
      throw new InputError('새 연결을 열 수 없습니다.')
    this.#rooms.set(k, peers)
    let stop: () => void
    const encoder = new TextEncoder()
    return new ReadableStream<Uint8Array>({
      start: (controller) => {
        const timer = setInterval(() => {
          let active = false
          try {
            active = valid()
          } catch {
            /* host closed */
          }
          if (!active) stop()
          else peer.send('\n')
        }, 15000)
        timer.unref()
        const peer: Frame = {
          since: Date.now(),
          value: null,
          visible: input.visible ?? true,
          last: 0,
          send(data) {
            if ((controller.desiredSize ?? 0) < -4) {
              queueMicrotask(stop)
              return
            }
            controller.enqueue(encoder.encode(data))
          },
          close: () => {
            try {
              controller.close()
            } catch {
              /* already closed */
            }
          },
        }
        stop = () => {
          if (peers.get(input.frame) !== peer) return
          peers.delete(input.frame)
          clearInterval(timer)
          signal.removeEventListener('abort', stop)
          peer.close()
          if (!peers.size) this.#rooms.delete(k)
          else broadcast()
        }
        signal.addEventListener('abort', stop, { once: true })
        peers.set(input.frame, peer)
        broadcast()
      },
      cancel() {
        stop()
      },
    })
  }
}
