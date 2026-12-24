import { testRunner, type ToolEvent } from './claude-stream.ts'
import { InputError } from './input-error.ts'

// Never reflect stderr, commands, MCP arguments, or provider responses in errors.
export function cliFailure(detail: string) {
  if (
    /not logged in|login required|please (?:log|sign) in|unauthorized|invalid.api.key|authentication failed|token (?:has )?expired|\b401\b/i.test(
      detail,
    )
  )
    return '로그인이 필요합니다. 호스트에서 해당 CLI에 다시 로그인하세요.'
  if (/quota|rate.limit|usage.limit|\b429\b/i.test(detail))
    return '사용 한도에 도달했습니다. 계정의 사용량과 초기화 시각을 확인하세요.'
  if (/unknown option|unexpected argument|unrecognized (?:option|argument)/i.test(detail))
    return '설치된 CLI가 실행 옵션을 지원하지 않습니다. 버전을 확인하세요.'
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|network error|connection timed out|failed to connect/i.test(detail))
    return '서비스에 연결하지 못했습니다. 호스트의 네트워크 연결을 확인하세요.'
  if (/permission denied|EACCES|operation not permitted/i.test(detail))
    return '접근이 거부되었습니다. 실행 파일과 작업 폴더의 권한을 확인하세요.'
}

const tools = new Map([
  ['command_execution', 'shell'],
  ['file_change', 'edit'],
  ['web_search', 'search'],
  ['mcp_tool_call', 'mcp'],
  ['collab_tool_call', 'agent'],
])

// codex exec --json emits completed messages rather than text deltas. Publish
// only agent messages and opaque tool lifecycle events, not the JSONL itself.
export class CodexStream {
  #pending = ''
  #answer = ''
  #complete = false
  #failure?: string
  #running = new Set<string>()
  #emit: (text: string, replace?: boolean) => void
  #tool: (event: ToolEvent) => void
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
    const lines = (this.#pending + chunk).split('\n')
    this.#pending = lines.pop()!
    if (this.#pending.length > 8_000_000) throw new InputError('Codex 이벤트가 너무 큽니다.')
    for (const line of lines) {
      if (!line.trim()) continue
      const event = JSON.parse(line)
      if (event.type === 'thread.started') this.#identify(event.thread_id)
      if (event.type === 'turn.failed')
        throw new InputError(
          'Codex: ' +
            (cliFailure(String(event.error?.message)) ?? this.#failure ?? '작업을 완료하지 못했습니다.'),
        )
      if (event.type === 'error') this.#failure = cliFailure(String(event.message))
      if (event.type === 'turn.completed') this.#complete = true
      const item = event.item
      if (!item || !['item.started', 'item.completed'].includes(event.type)) continue
      const done = event.type === 'item.completed'
      if (done && item.type === 'agent_message' && typeof item.text === 'string') {
        if (Buffer.byteLength(item.text) > 2_000_000) throw new InputError('Codex 응답이 2 MB를 넘었습니다.')
        this.#emit(item.text, !!this.#answer)
        this.#answer = item.text
        continue
      }
      const toolName = tools.get(item.type)
      if (!toolName || typeof item.id !== 'string') continue
      const toolCallId = item.id
      if (!this.#running.has(toolCallId)) {
        this.#running.add(toolCallId)
        this.#tool({ type: 'tool_execution_start', toolCallId, toolName })
      }
      if (done) {
        this.#running.delete(toolCallId)
        const runner =
          item.type === 'command_execution' && typeof item.exit_code === 'number' && testRunner(item.command)
        this.#tool({
          type: 'tool_execution_end',
          ...(runner ? { testRunner: runner } : {}),
          toolCallId,
          isError: item.status === 'failed' || (typeof item.exit_code === 'number' && item.exit_code !== 0),
        })
      }
    }
  }
  finish() {
    this.write('\n')
    if (!this.#complete || !this.#answer.trim())
      throw new InputError(
        'Codex: ' + (this.#failure ?? '완료된 응답을 확인하지 못했습니다. 작업 기록을 확인하세요.'),
      )
    return this.#answer.trim()
  }
}
