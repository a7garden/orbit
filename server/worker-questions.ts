import { randomUUID } from 'node:crypto'
import type { Question } from '../shared/interaction.ts'
import type { Reply } from './local-pi.ts'

export function askWorker(
  token: string,
  send: (reply: Reply) => void,
  question: Question,
  signal?: AbortSignal,
  timeout = 300000,
) {
  if (signal?.aborted) return Promise.resolve(null)
  return new Promise<string | null>((resolve) => {
    const task = randomUUID()
    function done(value: string | null) {
      clearTimeout(timer)
      process.off('message', answer)
      signal?.removeEventListener('abort', cancel)
      resolve(value)
    }
    function cancel() {
      send({ type: 'dismiss', task })
      done(null)
    }
    function answer(message: { token?: string; task?: string; type?: string; value?: string | null }) {
      if (message.token === token && message.task === task && message.type === 'answer')
        done(message.value ?? null)
    }
    const timer = setTimeout(cancel, Math.min(300000, timeout)).unref()
    process.on('message', answer)
    signal?.addEventListener('abort', cancel, { once: true })
    send({ type: 'question', task, question })
  })
}

export function toolQuestion(name: string, input: object): Question {
  const args = input as Record<string, unknown>
  const target = [args.path, args.command, args.op, args.id]
    .filter((v): v is string => typeof v === 'string')
    .join(' · ')
  // Overlong targets fail validation at the host; never offer blind approval.
  return { kind: 'tool', title: name, detail: target }
}
