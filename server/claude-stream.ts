// Claude Code --output-format stream-json. Only public text and call lifecycle
// leave this adapter. Never relay a raw line, tool input/result, thinking or diagnostics.
export type ToolEvent = {
  type: 'tool_execution_start' | 'tool_execution_end'
  toolCallId: string
  toolName?: string
  isError?: boolean
}

export class ClaudeStream {
  #line = ''
  #answer = ''
  #streamed = false
  #separate = false
  #hasText = false
  #calls = new Set<string>()
  #emit: (text: string) => void
  #tool: (event: ToolEvent) => void

  constructor(emit: (text: string) => void, tool: (event: ToolEvent) => void) {
    this.#emit = emit
    this.#tool = tool
  }

  write(chunk: string) {
    const lines = (this.#line + chunk).split('\n')
    this.#line = lines.pop()!
    for (const line of lines) if (line.trim()) this.#accept(line)
  }

  #text(text: unknown) {
    if (typeof text !== 'string' || !text) return
    if (this.#hasText && this.#separate) this.#emit('\n\n')
    this.#hasText = true
    this.#separate = false
    this.#emit(text)
  }

  #start(id: unknown, name: unknown) {
    if (typeof id !== 'string' || typeof name !== 'string' || this.#calls.has(id)) return
    this.#calls.add(id)
    this.#tool({ type: 'tool_execution_start', toolCallId: id, toolName: name })
  }

  #accept(line: string) {
    const msg = JSON.parse(line)
    if (!msg || msg.parent_tool_use_id) return
    if (msg.type === 'stream_event') {
      const event = msg.event
      if (event?.type === 'message_start') this.#streamed = false
      const block = event?.content_block
      if (event?.type === 'content_block_start' && block?.type === 'tool_use')
        this.#start(block.id, block.name)
      if (event?.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
        this.#streamed = true
        this.#text(event.delta.text)
      }
    } else if (msg.type === 'assistant' && !msg.error) {
      for (const block of msg.message?.content ?? []) {
        if (block.type === 'tool_use') this.#start(block.id, block.name)
        if (block.type === 'text' && !this.#streamed) this.#text(block.text)
      }
    } else if (msg.type === 'user' && Array.isArray(msg.message?.content)) {
      for (const block of msg.message.content) {
        if (block.type !== 'tool_result' || !this.#calls.delete(block.tool_use_id)) continue
        this.#tool({
          type: 'tool_execution_end',
          toolCallId: block.tool_use_id,
          isError: block.is_error === true,
        })
        this.#separate = true
        this.#streamed = false
      }
    } else if (msg.type === 'result') {
      this.#answer =
        msg.subtype === 'success' && !msg.is_error && typeof msg.result === 'string' ? msg.result.trim() : ''
    }
  }

  finish() {
    if (this.#line.trim()) this.#accept(this.#line)
    return this.#answer
  }
}
