import { InputError } from './input-error.ts'

// Keep the wire budget separate from the answer. Verbose tool results are
// discarded one record at a time, never copied into the public transcript.
export const claudeWireLimit = 64_000_000
const recordLimit = 8_000_000
const answerLimit = 2_000_000
export function testRunner(command: unknown) {
  if (typeof command !== 'string' || /[;&|$<>\n\r`]/.test(command)) return
  const runner = command
    .trim()
    .match(
      /^(?:(?:npm|pnpm|yarn|bun) (?:run )?test|node --test|cargo test|go test|pytest|vitest|jest|swift test)(?=\s|$)/,
    )?.[0]
  return runner
}
export type ToolEvent = {
  testRunner?: string
  type: 'tool_execution_start' | 'tool_execution_end'
  toolCallId: string
  toolName?: string
  isError?: boolean
}

type Message = { id?: string; blocks: Map<number, string>; next: number; last: number }

export class ClaudeStream {
  #line = ''
  #bytes = 0
  #answer = ''
  #previous = ''
  #text = ''
  #current?: Message
  #finished = new Set<string>()
  #frames = new Set<string>()
  #calls = new Set<string>()
  #emit: (text: string, replace?: boolean) => void
  #tool: (event: ToolEvent) => void

  #tests = new Map<string, string>()
  #identify: (id: unknown) => void
  constructor(
    emit: (text: string, replace?: boolean) => void,
    tool: (event: ToolEvent) => void,
    identify: (id: unknown) => void = () => {},
  ) {
    this.#identify = identify
    this.#emit = emit
    this.#tool = tool
  }

  write(chunk: string) {
    const lines = chunk.split('\n')
    for (const [i, line] of lines.entries()) {
      this.#bytes += Buffer.byteLength(line)
      if (this.#bytes > recordLimit) throw new InputError('Claude Code 이벤트 한 건이 8 MB를 넘었습니다.')
      this.#line += line
      if (i === lines.length - 1) break
      if (this.#line.trim()) this.#accept(this.#line)
      this.#bytes = 0
      this.#line = ''
    }
  }

  #message(id?: string, start = false) {
    if (id && this.#finished.has(id)) return
    if (this.#current && (id ? this.#current.id === id : !start)) return this.#current
    if (this.#current?.id) this.#finished.add(this.#current.id)
    this.#previous = this.#text ? this.#text + '\n\n' : ''
    this.#current = { id, blocks: new Map(), next: 0, last: 0 }
    return this.#current
  }

  #block(message: Message, index: number, value: unknown, append = false) {
    if (typeof value !== 'string' || !Number.isSafeInteger(index) || index < 0) return
    const before = message.blocks.get(index) ?? ''
    const next = append ? before + value : value
    if ((!value && append) || (!append && next === before)) return
    message.blocks.set(index, next)
    // Common case: append only the new tail. A final block may fill a gap,
    // correct an earlier delta or arrive after another block has started.
    const extend = index >= message.last && (append || next.startsWith(before))
    const text = extend
      ? (message.blocks.size === 1 && !before ? this.#previous : this.#text) + next.slice(before.length)
      : this.#previous +
        [...message.blocks]
          .sort(([a], [b]) => a - b)
          .map(([, part]) => part)
          .join('')
    message.last = Math.max(message.last, index)
    if (text.length > answerLimit) throw new InputError('Claude Code 실시간 본문이 200만 자를 넘었습니다.')
    if (text !== this.#text) {
      const replace = !extend && !text.startsWith(this.#text)
      this.#emit(replace ? text : text.slice(this.#text.length), replace)
      this.#text = text
    }
  }

  #start(id: unknown, name: unknown) {
    if (typeof id !== 'string' || typeof name !== 'string' || this.#calls.has(id)) return
    this.#calls.add(id)
    this.#tool({ type: 'tool_execution_start', toolCallId: id, toolName: name })
  }

  #accept(line: string) {
    const msg = JSON.parse(line)
    if (!msg || msg.parent_tool_use_id) return
    if ((msg?.type === 'system' && msg.subtype === 'init') || msg?.type === 'result')
      this.#identify(msg.session_id)
    if (typeof msg.uuid === 'string') {
      if (this.#frames.has(msg.uuid)) return
      this.#frames.add(msg.uuid)
    }
    if (msg.type === 'stream_event') {
      const event = msg.event
      if (event?.type === 'message_start') {
        this.#message(event.message?.id, true)
        return
      }
      const block = event?.content_block
      if (event?.type === 'content_block_start' && block?.type === 'tool_use')
        this.#start(block.id, block.name)
      if (event?.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
        const message = this.#message()
        if (message) this.#block(message, event.index ?? 0, event.delta.text, true)
      }
    } else if (msg.type === 'assistant' && !msg.error) {
      const message = this.#message(msg.message?.id)
      if (!message) return
      const blocks = msg.message?.content ?? []
      // Claude emits individual completed blocks as well as whole-message snapshots.
      const first = blocks.length === 1 ? message.next : 0
      for (const [i, block] of blocks.entries()) {
        if (block.type === 'tool_use') {
          this.#start(block.id, block.name)
          const runner = block.name === 'Bash' && testRunner(block.input?.command)
          if (runner) this.#tests.set(block.id, runner)
        }
        if (block.type === 'text') this.#block(message, first + i, block.text)
      }
      message.next = Math.max(message.next, first + blocks.length)
    } else if (msg.type === 'user' && Array.isArray(msg.message?.content)) {
      for (const block of msg.message.content) {
        if (block.type !== 'tool_result' || !this.#calls.delete(block.tool_use_id)) continue
        this.#tool({
          type: 'tool_execution_end',
          toolCallId: block.tool_use_id,
          isError: block.is_error === true,
          ...(this.#tests.has(block.tool_use_id) ? { testRunner: this.#tests.get(block.tool_use_id) } : {}),
        })
        this.#tests.delete(block.tool_use_id)
        if (this.#current?.id) this.#finished.add(this.#current.id)
        this.#current = undefined
      }
    } else if (msg.type === 'result') {
      this.#answer =
        msg.subtype === 'success' && !msg.is_error && typeof msg.result === 'string' ? msg.result.trim() : ''
      if (Buffer.byteLength(this.#answer) > answerLimit)
        throw new InputError('Claude Code 최종 답변이 2 MB를 넘었습니다.')
    }
  }

  finish() {
    if (this.#line.trim()) this.#accept(this.#line)
    return this.#answer
  }
}
