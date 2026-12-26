import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WebSocket } from 'ws'
import { Workspace } from '../workspace.ts'
import { agentPrograms } from '../server/chat-cli.ts'
import { Engine } from '../server/engine.ts'
import type { AgentRuntime } from '../server/runtime.ts'
import { attachPanels } from '../server/panels.ts'
import { cloudFixture } from './cloud-fixture.ts'
import type { BrowserManager } from '../server/browser.ts'
import { shellEnvironment } from '../plugins/terminal/console.ts'
import { createAPI } from '../server/api.ts'
import { parseStyle, promptName, paneBindings, terminalProfiles } from '../server/terminal-style.ts'
import { projectLink } from '../shared/links.ts'
import { command, type View } from '../shared/model.ts'
import { tabStatuses } from '../shared/sidebar.ts'
import { arrange, dropEdge, windowLayout, windowTargets } from '../shared/layout.ts'

function fixture(t: TestContext) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'orbit-platform-')))
  const db = new Workspace(join(home, 'test.sqlite'))
  t.after(() => {
    db.close()
    rmSync(home, { recursive: true, force: true })
  })
  db.addProject('Demo', home)
  const thread = db.execute({ type: 'project.session', project: 'Demo' })
  return { home, db, thread }
}

test('browser, terminal and chat retain independent keys but share only their owning project', (t) => {
  const { thread, db } = fixture(t)
  const targets = windowTargets(db.view('pi'))
  const chat = 'thread/' + thread,
    terminal = chat + '/terminal',
    browser = chat + '/browser'
  const shell = chat + '/shell'
  assert.equal(targets.get(shell)?.tool, 'shell')
  assert.equal(targets.get(shell)?.project, targets.get(terminal)?.project)
  const original = windowLayout([chat, terminal, browser, shell], targets, chat, null).layout!
  for (const [x, y, edge, axis, visible] of [
    [0.05, 0.5, 'left', 'columns', [browser, chat]],
    [0.95, 0.5, 'right', 'columns', [chat, browser]],
    [0.5, 0.05, 'top', 'rows', [browser, chat]],
    [0.5, 0.95, 'bottom', 'rows', [chat, browser]],
  ] as const) {
    assert.equal(dropEdge(x, y, false), edge)
    const next = arrange(original, { type: 'drop', key: browser, anchor: chat, edge })
    assert.deepEqual(next.visible, visible)
    assert.equal(next.axis, axis)
    assert.equal(next.focus, browser)
    assert.deepEqual(windowLayout(next.tabs, targets, browser, next).layout, next)
    assert.deepEqual(arrange(next, { type: 'close', key: browser }).visible, [chat])
  }
  assert.equal(dropEdge(0.01, 0.7, true), 'bottom')
  assert.equal(
    arrange(original, { type: 'drop', key: 'project/foreign', anchor: chat, edge: 'top' }),
    original,
  )
  assert.equal(arrange(original, { type: 'drop', key: chat, anchor: chat, edge: 'left' }), original)
})

test('approval wins over active work; queues and old errors do not mask a new answer', () => {
  const rows = (phases: string[]) => phases.map((phase) => ({ thread: 'one', phase }))
  const status = (phases: string[]) =>
    tabStatuses({ latest: rows(['done']), runs: rows(phases) } as Pick<View, 'latest' | 'runs'>).get('one')
  assert.equal(status(['approval', 'running', 'queued']), '승인 대기')
  assert.equal(status(['running', 'queued']), '실행 중')
  assert.equal(status(['queued']), '대기 중')
  assert.equal(status(['failed', 'done']), '완료')
})

test('Windows links stay inside their drive and use safe file panel components', () => {
  const root = 'C:\\Work\\Demo'
  for (const path of ['C:\\Work\\Demo\\src\\a.ts', 'file:///C:/Work/Demo/src/a.ts#L4', 'src/a.ts'])
    assert.deepEqual(projectLink(root, path), ['src', 'a.ts'])
  for (const path of [
    'C:\\Work\\Demo2\\file',
    'D:/Work/Demo/file',
    '..\\private',
    'src\\..\\private',
    '//host/share',
    'src/name:stream',
    '/absolute',
  ])
    assert.equal(projectLink(root, path), undefined, path)
  const programs = agentPrograms('codex', 'C:\\Users\\Demo', true, {
    APPDATA: 'C:\\Users\\Demo\\AppData\\Roaming',
    PATH: 'C:\\unsafe',
  })
  assert.ok(
    programs.some((a) => a[0] === process.execPath && a[1].endsWith('\\@openai\\codex\\bin\\codex.js')),
  )
  assert.ok(!programs.flat().some((s) => /unsafe|\.cmd$/i.test(s)))
})

test('profile scan recognizes prompt initializers without executing or exporting commands', async (t) => {
  const { home } = fixture(t)
  assert.equal(promptName('# eval "$(starship init zsh)"'), undefined)
  assert.equal(promptName('eval "$(starship init zsh)"'), 'Starship')
  assert.equal(promptName('oh-my-posh init pwsh | Invoke-Expression'), 'Oh My Posh')
  assert.equal(promptName('PS1="private value"'), '사용자 지정')
  const config = join(home, '.config', 'herdr')
  mkdirSync(config, { recursive: true })
  const keys =
    '[keys]\nfocus_pane_left = ["prefix+h","ctrl+shift+left"]\nfocus_pane_up = "prefix+k"\n[[keys.command]]\nfocus_pane_down="cmd+down"\ncommand="private"'
  assert.deepEqual(paneBindings(keys), { paneLeft: 'Ctrl+Shift+ArrowLeft' })
  writeFileSync(join(config, 'config.toml'), keys)
  writeFileSync(join(home, '.zshrc'), 'echo private; eval "$(starship init zsh)"')
  const result = await terminalProfiles(home, { SHELL: '/bin/zsh' })
  assert.deepEqual(result.herdr, { paneLeft: 'Ctrl+Shift+ArrowLeft' })
  if (process.platform !== 'win32') assert.equal(result.prompt, 'Starship')
  assert.ok(!JSON.stringify(result).includes('private'))
})

test('shell opt-in needs an explicit same-origin local grant and is reversible', async (t) => {
  const { db, home } = fixture(t)
  const engine = new Engine(db, home)
  engine.tools = { chrome: false, cua: null, localShell: false }
  const host = '127.0.0.1:48888'
  const origin = 'http://' + host
  const writes: boolean[] = []
  const access = await cloudFixture()
  const api = createAPI(
    engine,
    host,
    new EventTarget(),
    home,
    undefined,
    undefined,
    undefined,
    undefined,
    access.cloud,
    { forced: false, set: (on) => writes.push(on) },
  )
  const request = (mode: string, extra: Record<string, string> = {}) =>
    api.request(origin + '/api/terminal/shell/' + mode, {
      method: 'POST',
      headers: { host, origin, 'X-Orbit-Client': '1', 'X-Orbit-Confirm': 'shell-' + mode, ...extra },
    })
  for (const headers of [
    { 'X-Orbit-Confirm': '' },
    { origin: 'https://other.invalid' },
    { 'x-forwarded-for': '127.0.0.1' },
  ] as Record<string, string>[])
    assert.equal((await request('on', headers)).status, 403)
  const remote = { ...access.headers, origin: access.origin, 'cf-access-jwt-assertion': await access.issue() }
  assert.equal((await request('on', remote)).status, 403)
  assert.equal((await request('bad')).status, 403)
  assert.deepEqual(writes, [])
  assert.equal((await request('on')).status, 200)
  assert.equal(engine.tools.localShell, true)
  const state = await (
    await api.request(origin + '/api/state', { headers: { ...remote, 'X-Orbit-Client': '1' } })
  ).json()
  assert.equal(state.tools.localShell, true)
  assert.equal(state.tools.canEnableShell, false)
  assert.equal(state.projectChanges, false)
  assert.equal((await request('off')).status, 200)
  assert.equal(engine.tools.localShell, false)
  assert.deepEqual(writes, [true, false])
})

test('terminal imports ANSI palette slots and passes profile locations without host credentials', () => {
  assert.deepEqual(parseStyle('palette = 0=#102030\npalette = 15=#abcdef\npalette = 16=#123456').style.ansi, {
    black: '#102030',
    brightWhite: '#abcdef',
  })
  assert.deepEqual(parseStyle('color4 #554433\ncolor7 bad', true).style.ansi, { blue: '#554433' })
  const env = shellEnvironment({
    ZDOTDIR: '/demo',
    STARSHIP_CONFIG: '/demo/config',
    ORBIT_PRIVATE: 'no',
    API_KEY: 'no',
    NODE_OPTIONS: 'no',
  })
  assert.equal(env.ZDOTDIR, '/demo')
  assert.equal(env.STARSHIP_CONFIG, '/demo/config')
  assert.ok(!Object.values(env).includes('no'))
})

test(
  'project engine creation selects each CLI and streams public stdout without invoking Pi',
  { skip: process.platform === 'win32' },
  async (t) => {
    const { home, db } = fixture(t)
    const old = process.env.HOME
    process.env.HOME = home
    const engine = new Engine(db, home, {} as AgentRuntime)
    const bin = join(home, '.local/bin')
    mkdirSync(bin, { recursive: true })
    try {
      for (const id of ['claude', 'codex', 'cursor', 'gemini', 'opencode']) {
        const name = id === 'cursor' ? 'cursor-agent' : id
        const output =
          id === 'claude'
            ? [
                {
                  type: 'assistant',
                  message: {
                    content: [
                      { type: 'tool_use', id: 'private-id', name: 'Read', input: { path: 'not public' } },
                    ],
                  },
                },
                {
                  type: 'user',
                  message: {
                    content: [{ type: 'tool_result', tool_use_id: 'private-id', content: 'not public' }],
                  },
                },
                { type: 'assistant', message: { content: [{ type: 'text', text: 'claude 답변' }] } },
                { type: 'result', subtype: 'success', result: 'claude 답변' },
              ]
                .map((value) => JSON.stringify(value))
                .join('\n')
            : id === 'codex'
              ? [
                  {
                    type: 'item.started',
                    item: { id: 'cmd', type: 'command_execution', command: 'not public' },
                  },
                  {
                    type: 'item.completed',
                    item: {
                      id: 'cmd',
                      type: 'command_execution',
                      exit_code: 0,
                      aggregated_output: 'not public',
                    },
                  },
                  { type: 'item.completed', item: { type: 'agent_message', text: 'codex 답변' } },
                  { type: 'turn.completed' },
                ]
                  .map((value) => JSON.stringify(value))
                  .join('\n')
              : id + ' 답변'
        writeFileSync(
          join(bin, name),
          `#!/bin/sh\n/bin/cat >/dev/null\nprintf '%s' '${output}'\nprintf "not public" >&2\n`,
          { mode: 0o700 },
        )
        const thread = db.execute(command.parse({ type: 'project.session', project: 'Demo', engine: id }))
        assert.equal(db.effective(db.target(thread)).engine, id)
        const request = db.execute({
          type: 'message.send',
          thread,
          prompt: 'hello',
          request: crypto.randomUUID(),
        })
        engine.tick()
        const stream = engine.progress(request)
        assert.ok(stream)
        const data = await new Response(stream).text()
        await engine.settle()
        assert.equal(db.run(request).result, id + ' 답변')
        const last = JSON.parse(data.trim().split('\n').at(-1)!)
        assert.equal(last.text, id + ' 답변')
        if (id === 'claude' || id === 'codex') {
          assert.deepEqual(last.calls, [
            { sequence: 1, name: id === 'claude' ? 'Read' : 'shell', state: 'ended' },
          ])
          const saved = db.view('pi').runs.find((r) => r.id === request)?.activity
          assert.deepEqual(saved, { actions: 1, calls: last.calls })
        }
        assert.doesNotMatch(data, /not public|private-id/)
        assert.equal(engine.progress(request), undefined)
      }
    } finally {
      await engine.close()
      if (old) process.env.HOME = old
      else delete process.env.HOME
    }
  },
)

test(
  'local and authenticated remote shells load the project profile and only resume on their own origin',
  { skip: process.platform !== 'darwin', timeout: 15000 },
  async (t) => {
    const { home, thread, db } = fixture(t)
    const saved = { HOME: process.env.HOME, SHELL: process.env.SHELL, ZDOTDIR: process.env.ZDOTDIR }
    Object.assign(process.env, { HOME: home, SHELL: '/bin/zsh', ZDOTDIR: home })
    writeFileSync(join(home, '.zshrc'), 'print -r -- "orbit-profile:$PWD"\n')
    const server = createServer().listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const access = await cloudFixture()
    const tailnet = { host: 'orbit.qa.ts.net', login: 'owner@example.com' }
    const stop = attachPanels(
      server,
      db,
      address.port,
      {} as BrowserManager,
      tailnet,
      undefined,
      access.cloud,
      true,
    )
    const host = '127.0.0.1:' + address.port
    const token = crypto.randomUUID()
    const connect = (action: string, key = token) =>
      new WebSocket('ws://' + host + '/api/console/' + thread + '?shell', 'orbit-pty-' + action + '-' + key, {
        origin: 'http://' + host,
      })
    const socket = connect('start')
    t.after(() => {
      socket.terminate()
      stop()
      server.close()
      for (const [k, v] of Object.entries(saved))
        if (v === undefined) delete process.env[k]
        else process.env[k] = v
    })
    await new Promise<void>((resolve, reject) => {
      let output = ''
      socket.on('message', (bytes) => {
        output += String(bytes)
        if (output.includes('orbit-profile:' + home)) resolve()
      })
      socket.on('error', reject)
      socket.on('close', () => reject(Error('shell closed before profile was loaded')))
    })
    const proxy = (headers: Record<string, string>, action = 'start', key = crypto.randomUUID()) =>
      new WebSocket('ws://' + host + '/api/console/' + thread + '?shell', 'orbit-pty-' + action + '-' + key, {
        headers,
      })
    const remote = {
      ...access.headers,
      origin: access.origin,
      'cf-access-jwt-assertion': await access.issue(),
    }
    const serve = {
      host: tailnet.host,
      origin: 'https://' + tailnet.host,
      'tailscale-user-login': tailnet.login,
      'x-forwarded-proto': 'https',
    }
    for (const headers of [
      { ...access.headers, origin: access.origin },
      { ...remote, origin: 'https://other.invalid' },
      { ...serve, 'tailscale-user-login': 'other@example.com' },
    ])
      await assert.rejects(once(proxy(headers), 'open'), /hang up|reset/i)
    for (const headers of [remote, serve]) {
      const ws = proxy(headers)
      t.after(() => ws.terminate())
      let output = ''
      await new Promise<void>((resolve, reject) => {
        let sent = false
        ws.on('error', reject)
        ws.on('close', () => reject(Error('remote shell closed before response')))
        ws.on('message', (bytes) => {
          output += String(bytes)
          if (!sent && output.includes('orbit-profile:' + home)) {
            sent = true
            ws.send(Buffer.from('print remote-$((6*7))\r'))
          }
          if (output.includes('remote-42')) resolve()
        })
      })
      ws.close(1000)
      await once(ws, 'close')
    }
    // A duplicate client must not take over or spawn another PTY.
    assert.equal((await once(connect('resume'), 'close'))[0], 1008)
    const ready = once(socket, 'message')
    socket.send(Buffer.from('export ORBIT_TEST_CONTINUITY=alive\r'))
    await ready
    socket.terminate()
    await once(socket, 'close')
    assert.equal((await once(connect('resume', crypto.randomUUID()), 'close'))[0], 1008)
    assert.equal((await once(proxy(remote, 'resume', token), 'close'))[0], 1008)
    const resumed = connect('resume')
    t.after(() => resumed.terminate())
    await once(resumed, 'open')
    const response = new Promise<void>((resolve, reject) => {
      let output = ''
      resumed.on('message', (data) => {
        output += String(data)
        if (output.includes('still-alive')) resolve()
      })
      resumed.on('close', () => reject(Error('PTY did not resume')))
    })
    resumed.send(Buffer.from('print "still-$ORBIT_TEST_CONTINUITY"\r'))
    await response
    resumed.close(1000)
    await once(resumed, 'close')
    assert.equal((await once(connect('resume'), 'close'))[0], 1008)
  },
)

test(
  'interactive CLI uses only the selected local program in its project PTY',
  {
    skip: process.platform !== 'darwin',
    timeout: 15000,
  },
  async (t) => {
    const { home, db, thread } = fixture(t)
    const oldHome = process.env.HOME
    process.env.HOME = home
    t.after(() => {
      if (oldHome === undefined) delete process.env.HOME
      else process.env.HOME = oldHome
    })
    const bin = join(home, '.local/bin')
    mkdirSync(bin, { recursive: true })
    const server = createServer().listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    let enabled = true
    const access = await cloudFixture()
    const remote = { ...access.headers, 'cf-access-jwt-assertion': await access.issue() }
    const stop = attachPanels(
      server,
      db,
      address.port,
      {} as BrowserManager,
      undefined,
      undefined,
      access.cloud,
      (agent) => agent && enabled,
    )
    t.after(() => {
      stop()
      server.close()
    })
    const host = '127.0.0.1:' + address.port
    function connect(id: string, engine: string, origin = 'http://' + host) {
      const ws = new WebSocket('ws://' + host + '/api/console/' + id + '?agent=' + engine, {
        origin,
        headers: origin === access.origin ? remote : undefined,
      })
      t.after(() => ws.terminate())
      return ws
    }
    for (const engine of ['claude', 'codex', 'pi'] as const) {
      writeFileSync(
        join(bin, engine),
        `#!/bin/sh
test -t 0 && test -t 1 || exit 1
printf 'ready:%s:%s:%s\\n' "$0" "$#" "$PWD"
read -r line
printf 'reply:%s\\n' "$line"
`,
        { mode: 0o700 },
      )
      const id = db.execute({ type: 'project.session', project: 'Demo', engine })
      const ws = connect(id, engine, engine === 'pi' ? access.origin : undefined)
      let output = ''
      ws.on('message', (data) => {
        output += String(data)
      })
      await once(ws, 'open')
      ws.send(Buffer.from('hello\r'))
      const [code] = await once(ws, 'close')
      assert.equal(code, 1000)
      assert.ok(output.includes('ready:' + join(bin, engine) + ':0:' + home), output)
      assert.ok(output.includes('reply:hello'), output)
    }
    const id = db.execute({ type: 'project.session', project: 'Demo', engine: 'claude' })
    await Promise.all([
      connect(thread, 'claude'),
      connect(id, 'codex'),
      connect(id, 'claude&args=other'),
      connect(id, 'claude', 'https://example.org'),
    ].map((ws) => assert.rejects(once(ws, 'open'), /hang up|reset/i)))
    enabled = false
    await assert.rejects(once(connect(id, 'claude'), 'open'), /hang up|reset/i)
    await assert.rejects(once(connect(id, 'claude', access.origin), 'open'), /hang up|reset/i)
    enabled = true
    db.execute({ type: 'project.tools', project: 'Demo', enabled: ['read', 'bash'] })
    await assert.rejects(once(connect(id, 'claude'), 'open'), /hang up|reset/i)
  },
)

test('a shell socket is denied by default and cannot bypass project tool restrictions', async (t) => {
  const { thread, db } = fixture(t)
  for (const enabled of [false, true]) {
    if (enabled) db.execute({ type: 'project.tools', project: 'Demo', enabled: ['read'] })
    const server = createServer().listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const stop = attachPanels(
      server,
      db,
      address.port,
      {} as BrowserManager,
      undefined,
      undefined,
      undefined,
      enabled,
    )
    const host = '127.0.0.1:' + address.port
    const socket = new WebSocket('ws://' + host + '/api/console/' + thread + '?shell', {
      origin: 'http://' + host,
    })
    try {
      await assert.rejects(once(socket, 'open'), /hang up|reset/i)
    } finally {
      socket.terminate()
      stop()
      server.close()
    }
  }
})
