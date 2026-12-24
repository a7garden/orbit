// Opt-in: run the installed Claude Code against a loopback Messages fixture.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { executable, launchChat } from '../server/chat-cli.ts'
import { LiveTurn } from '../server/progress.ts'

test('Claude Code: partial text, local Read, result and no raw tool data', { timeout: 30000 }, async (t) => {
  const binary = executable('claude')?.[0]
  if (!binary || process.platform === 'win32') return t.skip('local Claude Code required on Unix')
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'orbit-claude-')))
  const file = join(home, 'fixture.txt')
  writeFileSync(file, 'private-fixture-data')
  let read = false
  let requests = 0
  const server = createServer(async (req, res) => {
    if (!req.url?.startsWith('/v1/messages')) return res.writeHead(404).end()
    let raw = ''
    for await (const data of req) raw += data
    read ||= raw.includes('private-fixture-data')
    const first = ++requests === 1
    const usage = { input_tokens: 10, output_tokens: 5 }
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    const emit = (type: string, data = {}) =>
      res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`)
    emit('message_start', {
      message: {
        id: 'msg_' + requests,
        type: 'message',
        role: 'assistant',
        model: 'claude-sonnet-4-5',
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage,
      },
    })
    emit('content_block_start', { index: 0, content_block: { type: 'text', text: '' } })
    emit('content_block_delta', {
      index: 0,
      delta: { type: 'text_delta', text: first ? '확인합니다.' : '확인 완료' },
    })
    emit('content_block_stop', { index: 0 })
    if (first) {
      emit('content_block_start', {
        index: 1,
        content_block: { type: 'tool_use', id: 'toolu_private', name: 'Read', input: {} },
      })
      emit('content_block_delta', {
        index: 1,
        delta: { type: 'input_json_delta', partial_json: JSON.stringify({ file_path: file }) },
      })
      emit('content_block_stop', { index: 1 })
    }
    emit('message_delta', {
      delta: { stop_reason: first ? 'tool_use' : 'end_turn', stop_sequence: null },
      usage,
    })
    emit('message_stop')
    res.end()
  })
  const old = process.env.HOME
  t.after(() => {
    process.env.HOME = old
    server.closeAllConnections()
    server.close()
    rmSync(home, { recursive: true, force: true })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  process.env.HOME = home
  const bin = join(home, '.local/bin')
  mkdirSync(bin, { recursive: true })
  writeFileSync(
    join(bin, 'claude'),
    `#!/bin/sh
exec /usr/bin/env -i HOME="$HOME" PATH=/usr/bin:/bin CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 ANTHROPIC_API_KEY=local-fixture ANTHROPIC_BASE_URL=http://127.0.0.1:${address.port} '${binary.replaceAll("'", "'\\''")}' --bare --strict-mcp-config --model claude-sonnet-4-5 --tools Read --allowedTools Read "$@"
`,
    { mode: 0o700 },
  )
  const turn = new LiveTurn('fixture')
  const answer = await launchChat(
    'claude',
    home,
    'Read fixture.txt',
    AbortSignal.timeout(25000),
    (delta) => turn.accept({ type: 'message_update', assistantMessageEvent: { type: 'text_delta', delta } }),
    (event) => turn.accept(event),
  )
  assert.equal(answer, '확인 완료')
  assert.equal(read, true)
  assert.deepEqual(turn.current(), {
    text: '확인합니다.\n\n확인 완료',
    tool: null,
    actions: 1,
    calls: [{ sequence: 1, name: 'Read', state: 'ended' }],
  })
})
