// A transient projection of public Pi events. Never forward tool input/output,
// thinking blocks, raw provider responses or extension UI messages to a client.
import { readTasks } from '../shared/tasks.ts'
import type { Progress } from '../shared/model.ts'
type Event = {
  type: string
  message?: { role?: string }
  assistantMessageEvent?: { type: string; delta?: string }
  toolName?: string
}
export class LiveTurn {
  readonly requestId: string
  #clients = new Set<ReadableStreamDefaultController<Uint8Array>>()
  #timer?: NodeJS.Timeout
  #closed = false
  #snapshot: Progress = { text: '', tool: null, actions: 0 }
  constructor(requestId: string) {
    this.requestId = requestId
  }
  current() {
    const text = this.#snapshot.text.split(/```orbit-(?:bots|ui)/, 1)[0]
    const tasks = readTasks(text)
    return { ...this.#snapshot, text, ...(tasks.length ? { tasks } : {}) }
  }
  accept(event: Event) {
    if (this.#closed) return
    const delta = event.assistantMessageEvent
    if (event.type === 'message_start' && event.message?.role === 'assistant') {
      const tasks = this.current().tasks
      if (tasks) this.#snapshot.tasks = tasks
      this.#snapshot.text = ''
      this.#snapshot.tool = null
    } else if (
      event.type === 'message_update' &&
      delta?.type === 'text_delta' &&
      typeof delta.delta === 'string'
    ) {
      this.#snapshot.text = (this.#snapshot.text + delta.delta).slice(-32000)
    } else if (event.type === 'tool_execution_start') {
      this.#snapshot.tool = event.toolName?.match(/^[\w.-]{1,64}$/)?.[0] ?? 'tool'
      this.#snapshot.actions++
    } else if (event.type === 'tool_execution_end') this.#snapshot.tool = null
    else return
    if (!this.#timer && this.#clients.size)
      this.#timer = setTimeout(() => {
        this.#timer = undefined
        const line = this.#line()
        for (const client of this.#clients) if ((client.desiredSize ?? 0) > 0) client.enqueue(line)
      }, 120)
  }
  #line() {
    return new TextEncoder().encode(JSON.stringify(this.current()) + '\n')
  }
  stream() {
    let handle: ReadableStreamDefaultController<Uint8Array>
    return new ReadableStream<Uint8Array>({
      start: (controller) => {
        handle = controller
        controller.enqueue(this.#line())
        if (this.#closed) controller.close()
        else this.#clients.add(controller)
      },
      cancel: () => {
        this.#clients.delete(handle)
      },
    })
  }
  close() {
    clearTimeout(this.#timer)
    this.#closed = true
    for (const client of this.#clients) {
      client.enqueue(this.#line())
      client.close()
    }
    this.#clients.clear()
  }
}
