import { createConnection } from 'node:net'
import { join } from 'node:path'
import { z } from 'zod'

const snapshot = z.object({
  state: z.enum(['idle', 'working']),
  failure: z.string().optional(),
  answers: z.array(z.object({ requestId: z.string(), text: z.string() })),
})

export interface AgentRuntime {
  readonly mode?: 'pi' | 'roam'
  catalog?(refresh?: boolean): Promise<import('../shared/pi.ts').PiCatalog>
  progress?(id: string): ReadableStream<Uint8Array> | undefined
  open(name: string, folder: string): Promise<string>
  send(
    session: string,
    requestId: string,
    text: string,
    folder: string,
    model?: string | null,
    discussion?: boolean,
  ): Promise<void>
  read(session: string): Promise<
    z.infer<typeof snapshot> & {
      stats?: import('../shared/pi.ts').SessionUsage
      quota?: import('../shared/pi.ts').AccountUsage
      reset?: number
    }
  >
  stop(session: string): Promise<boolean>
}

// Pi Roam 1.11.0 command transport. Only orbit.bridge is exposed to this adapter.
export class Roam implements AgentRuntime {
  #path: string
  constructor(directory: string) {
    this.#path = join(directory, 'server.sock')
    if (Buffer.byteLength(this.#path) > 103) throw new Error('Pi Roam 데이터 폴더 경로를 더 짧게 지정하세요.')
  }

  #call(args: Record<string, string>, timeout = 30000): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const socket = createConnection(this.#path)
      let received = ''
      const fail = (message: string) => {
        socket.destroy()
        reject(new Error(message))
      }
      socket.setTimeout(timeout, () => fail('Pi Roam 응답 시간이 초과됐습니다.'))
      socket.once('error', () => fail('Pi Roam 연결을 확인하세요.'))
      socket.once('end', () => fail('Pi Roam 연결이 종료됐습니다.'))
      socket.once('connect', () =>
        socket.write(JSON.stringify({ kind: 'command', name: 'orbit', args }) + '\n'),
      )
      socket.setEncoding('utf8').on('data', (chunk) => {
        received += chunk
        if (received.length > 8_000_000) return fail('Pi Roam 응답이 너무 큽니다.')
        const end = received.indexOf('\n')
        if (end === -1) return
        socket.destroy()
        try {
          const result = JSON.parse(received.slice(0, end))
          if (result.kind !== 'answer') {
            fail('Pi Roam에서 요청을 처리하지 못했습니다. 모델과 orbit.bridge 설정을 확인하세요.')
          } else resolve(result.value)
        } catch {
          fail('Pi Roam 응답을 읽지 못했습니다.')
        }
      })
    })
  }

  async ping() {
    return (await this.#call({ action: 'ping' }, 2500)) === 'orbit-v1'
  }
  async open(name: string, folder: string) {
    return z
      .string()
      .min(1)
      .parse(await this.#call({ action: 'open', folder, name }))
  }
  async send(session: string, requestId: string, text: string) {
    z.literal('submitted').parse(await this.#call({ action: 'send', session, requestId, text }))
  }
  async read(session: string) {
    return snapshot.parse(await this.#call({ action: 'read', session }))
  }
  async stop(session: string) {
    return z.boolean().parse(await this.#call({ action: 'stop', session }))
  }
}
