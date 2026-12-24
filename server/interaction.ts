import { randomUUID } from 'node:crypto'
import { question, type Question, type PendingQuestion } from '../shared/interaction.ts'

// In memory only. Losing the owning run, its worker or the host never grants access.
export class Questions {
  #pending = new Map<string, { item: PendingQuestion; finish: (reply: string | null) => void }>()
  list() {
    return [...this.#pending.values()].map((entry) => entry.item)
  }
  ask(thread: string, run: string, input: Question, signal: AbortSignal, changed: () => void) {
    const parsed = question.safeParse(input)
    if (signal.aborted || !parsed.success || this.#pending.size >= 64) return Promise.resolve(null)
    const id = randomUUID()
    const item = { ...parsed.data, id, run, thread, expires: Date.now() + 300000 }
    return new Promise<string | null>((resolve) => {
      const cancel = () => finish(null)
      const timer = setTimeout(cancel, 300000).unref()
      const finish = (value: string | null) => {
        if (!this.#pending.delete(id)) return
        clearTimeout(timer)
        signal.removeEventListener('abort', cancel)
        resolve(value)
        changed()
      }
      this.#pending.set(id, { item, finish })
      signal.addEventListener('abort', cancel, { once: true })
      changed()
    })
  }
  answer(id: string, value: unknown, valid: (item: PendingQuestion) => boolean) {
    const entry = this.#pending.get(id)
    if (!entry) return false
    const { item, finish } = entry
    if (item.expires <= Date.now() || !valid(item)) {
      finish(null)
      return false
    }
    if (
      value !== null &&
      (typeof value !== 'string' ||
        value.length > 4000 ||
        ((item.kind === 'tool' || item.kind === 'confirm') && value !== 'yes') ||
        (item.kind === 'select' && !item.choices?.includes(value)))
    )
      return false
    finish(value)
    return true
  }
}
