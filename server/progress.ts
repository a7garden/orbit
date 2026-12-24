// A transient projection of public Pi events. Never forward tool input/output,
// thinking blocks, raw provider responses or extension UI messages to a client.
import { readTasks } from '../shared/tasks.ts'
import type { Progress, ProgressFrame, ToolActivity } from '../shared/model.ts'
type Event = {
  type: string
  message?: { role?: string }
  assistantMessageEvent?: { type: string; delta?: string }
  toolName?: string
  toolCallId?: string
  isError?: boolean
}
const limit = 2_000_000
const encoder = new TextEncoder()
type Client = { incremental: boolean; previous?: string; dirty: boolean }
export class LiveTurn {
  readonly requestId: string
  #clients = new Map<ReadableStreamDefaultController<Uint8Array>, Client>()
  #timer?: NodeJS.Timeout
  #closed = false
  #tools = new Map<string, ToolActivity>()
  #recent: ToolActivity[] = []
  #prior = ''
  #afterTool = false
  #snapshot: Progress = { text: '', tool: null, actions: 0 }
  constructor(requestId: string) {
    this.requestId = requestId
  }
  current(): Progress {
    const visible = this.#snapshot.text.split(/```orbit-(?:bots|ui)/, 1)[0]
    const tasks = /작업 목록|TODO/i.test(visible) ? readTasks(visible) : []
    return {
      ...this.#snapshot,
      text: this.#prior + visible,
      ...(tasks.length ? { tasks } : {}),
      ...(this.#recent.length ? { calls: this.#recent.map((call) => ({ ...call })) } : {}),
    }
  }
  accept(event: Event) {
    if (this.#closed) return
    const delta = event.assistantMessageEvent
    if (event.type === 'message_start' && event.message?.role === 'assistant') {
      const { text, tasks } = this.current()
      if (tasks) this.#snapshot.tasks = tasks
      // A tool round is a continuation; a provider rewrite without tools replaces the draft.
      if (this.#afterTool && text.trim()) this.#prior = (text.trimEnd() + '\n\n').slice(0, limit)
      this.#afterTool = false
      this.#snapshot.text = ''
    } else if (
      event.type === 'message_update' &&
      delta?.type === 'text_delta' &&
      typeof delta.delta === 'string'
    ) {
      // Bound the prefix, never discard an opening fence and expose its payload.
      this.#snapshot.text = (this.#snapshot.text + delta.delta).slice(0, limit - this.#prior.length)
    } else if (event.type === 'tool_execution_start') {
      this.#afterTool = true
      const name = event.toolName?.match(/^[\w.-]{1,64}$/)?.[0] ?? 'tool'
      const key = event.toolCallId ?? name
      if (this.#tools.has(key)) return
      const call: ToolActivity = { sequence: ++this.#snapshot.actions, name, state: 'active' }
      this.#tools.set(key, call)
      this.#recent = [...this.#recent.slice(-7), call]
      this.#snapshot.tool = name
    } else if (event.type === 'tool_execution_end') {
      const key = event.toolCallId ?? event.toolName ?? this.#snapshot.tool ?? 'tool'
      const call = this.#tools.get(key)
      if (!call) return
      call.state = event.isError ? 'error' : 'ended'
      this.#tools.delete(key)
      this.#snapshot.tool = [...this.#tools.values()].at(-1)?.name ?? null
    } else return
    if (!this.#timer && this.#clients.size)
      this.#timer = setTimeout(() => {
        this.#timer = undefined
        const snapshot = this.current()
        for (const [controller, client] of this.#clients) {
          if ((controller.desiredSize ?? 0) > 0) this.#send(controller, client, snapshot)
          else client.dirty = true
        }
      }, 60)
  }
  #send(controller: ReadableStreamDefaultController<Uint8Array>, client: Client, snapshot: Progress) {
    const before = client.previous
    let frame: ProgressFrame = snapshot
    if (before !== undefined && snapshot.text.startsWith(before))
      frame = { ...snapshot, offset: before.length, text: snapshot.text.slice(before.length) }
    controller.enqueue(encoder.encode(JSON.stringify(frame) + '\n'))
    if (client.incremental) client.previous = snapshot.text
    client.dirty = false
  }
  stream(incremental = false) {
    let handle: ReadableStreamDefaultController<Uint8Array>
    const client: Client = { incremental, dirty: false }
    return new ReadableStream<Uint8Array>({
      start: (controller) => {
        handle = controller
        this.#send(controller, client, this.current())
        if (this.#closed) controller.close()
        else this.#clients.set(controller, client)
      },
      pull: (controller) => {
        if (client.dirty && !this.#closed) this.#send(controller, client, this.current())
      },
      cancel: () => {
        this.#clients.delete(handle)
      },
    })
  }
  close() {
    clearTimeout(this.#timer)
    this.#closed = true
    const snapshot = this.current()
    for (const [controller, client] of this.#clients) {
      this.#send(controller, client, snapshot)
      controller.close()
    }
    this.#clients.clear()
  }
}
