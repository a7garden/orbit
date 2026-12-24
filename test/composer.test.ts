import assert from 'node:assert/strict'
import { test } from 'node:test'
import { markerIndices, readingIndex } from '../plugins/threads/timeline.ts'
import { attachText, codeBlock, composeMessage, macControl } from '../plugins/threads/composer.ts'
import { command, messageLimit, type Thread } from '../shared/model.ts'
import { completeReference, droppedFile, fileReference, fileToken } from '../plugins/threads/references.ts'

test('project mentions are relative, caret-scoped and never copy file contents', () => {
  assert.deepEqual(fileToken('x @src/HEL end', 10), { path: 'src', query: 'hel', start: 2 })
  assert.deepEqual(fileToken('@"Work sheets/', 14), { path: 'Work sheets', query: '', start: 0 })
  for (const text of ['mail@host', '@.env', '@../x', '@src//x', '@"Work sheets" ']) {
    assert.equal(fileToken(text, text.length), undefined)
  }
  assert.equal(fileToken('@a', -1), undefined)
  assert.equal(fileToken('@a', 3), undefined)
  assert.deepEqual(completeReference('x @src/main.js then', 8, 'src/main.ts', false), {
    text: 'x @src/main.ts then',
    caret: 15,
  })
  for (const text of ['@export.md and more', '@export.md, and more', '@export.md。다음 문장']) {
    const done = completeReference(text, 3, 'export.md', false)!
    assert.equal(done.text, text)
    assert.equal(done.caret, 11)
    assert.equal(fileToken(done.text, done.caret), undefined)
  }
  assert.equal(
    completeReference('@"Work sheets/old.txt" tail', 15, 'Work sheets/New name.md', false)?.text,
    '@"Work sheets/New name.md" tail',
  )
  const folder = completeReference('@a', 2, 'a"b@c', true)!
  assert.deepEqual(fileToken(folder.text, folder.caret), { path: 'a"b@c', start: 0, query: '' })
  const drag = (path: string) => JSON.stringify({ project: 'A', path, content: 'ignore' })
  assert.equal(droppedFile(drag('src/name.ts'), 'B'), undefined)
  assert.equal(droppedFile(drag('src/name.ts'), 'A'), '@src/name.ts')
  assert.equal(droppedFile(drag('src/a b.ts'), 'A'), fileReference('src/a b.ts'))
  for (const path of ['/root', '../file', 'a/../b', 'file\ncmd', 'a/.env', 'A\\B'])
    assert.equal(droppedFile(drag(path), 'A'), undefined)
})

test('the turn map keeps both endpoints and finds a reading anchor without scanning the transcript', () => {
  for (const count of [0, 1, 5, 19, 20, 21, 40, 41, 257, 10_000]) {
    const markers = markerIndices(count)
    assert.equal(markers.length, Math.min(count, 20))
    assert.equal(new Set(markers).size, markers.length)
    if (count) {
      assert.equal(markers[0], 0)
      assert.equal(markers.at(-1), count - 1)
    }
    for (const anchor of [0, Math.floor(count / 3), count - 1, count]) {
      let reads = 0
      const index = readingIndex(count, (i) => {
        reads++
        return i >= anchor
      })
      assert.equal(index, Math.min(anchor, count - 1))
      assert.ok(reads <= Math.ceil(Math.log2(count + 1)))
    }
  }
})

test('code blocks preserve surrounding text, place the caret inside and escape nested fences', () => {
  const empty = codeBlock('', 0, 0)
  assert.equal(empty.value.slice(0, empty.caret) + 'x' + empty.value.slice(empty.caret), '```\nx\n```\n')
  assert.equal(codeBlock('before ``` after', 7, 10).value, 'before \n````\n```\n````\n after')
  assert.equal(codeBlock('a\nb\nc', 2, 3).value, 'a\n```\nb\n```\nc')
})

test('files stay in the draft as text, in order, with no implicit command or native app', async () => {
  const first = new File(['한글\n```\n'], '노트.md', { type: 'text/markdown' })
  const files = await attachText([first, new File(['/new'], 'list.txt')], [])
  assert.equal(composeMessage('/help', []), '/help')
  const full = composeMessage('요약해 줘', files)
  assert.equal(
    full,
    '요약해 줘\n\n첨부 파일: 노트.md\n````\n한글\n```\n````\n\n첨부 파일: list.txt\n```\n/new\n```',
  )
  assert.ok(!composeMessage('', files.slice(1)).startsWith('/'))
  const send = { type: 'message.send', thread: crypto.randomUUID(), request: crypto.randomUUID() }
  assert.deepEqual(command.parse({ ...send, prompt: full }), { ...send, prompt: full })
  const prefix = 'a'.repeat(messageLimit - composeMessage('', files).length - 2)
  assert.ok(command.safeParse({ ...send, prompt: composeMessage(prefix, files) }).success)
  assert.ok(!command.safeParse({ ...send, prompt: composeMessage(prefix + 'b', files) }).success)
})

test('attachment batches reject binary, invalid UTF-8, empty, duplicate and oversized files without partial changes', async () => {
  const file = new File(['existing'], 'sample.txt')
  const current = await attachText([file], [])
  for (const invalid of [
    new File(['\0abc'], 'nul.txt'),
    new File([new Uint8Array([255])], 'bad.txt'),
    new File(['%PDF-1.7'], 'test.pdf', { type: 'application/pdf' }),
    new File([' \n'], 'empty.txt'),
    new File(['x'.repeat(messageLimit)], 'long.txt'),
    file,
  ]) {
    await assert.rejects(attachText([new File(['new'], 'new.md'), invalid], current))
    assert.deepEqual(current, [{ name: 'sample.txt', text: 'existing' }])
  }
  await assert.rejects(attachText(Array(5).fill(file), current), /5개/)
})

test('Mac attachment is opt-in, respects project policy, capability and host mode', () => {
  const thread: Thread = {
    id: 't',
    kind: 'staff',
    name: '봇',
    role: '',
    project: 'p',
    paused: 0,
    archived: 0,
  }
  const tools = { platform: 'darwin', chrome: false, cua: 'test', cuaReady: false }
  const state = { mode: 'pi' as const, projects: [], tools }
  assert.deepEqual(macControl(state, thread), { agent: false, ready: false })
  tools.cuaReady = true
  assert.deepEqual(macControl(state, thread), { agent: false, ready: true })
  for (const mode of ['offline', 'preview'] as const)
    assert.equal(macControl({ ...state, mode }, thread), null)
  const windows = { ...tools, platform: 'win32' }
  assert.deepEqual(macControl({ ...state, tools: windows }, thread), { agent: false, ready: true })
  assert.deepEqual(macControl({ ...state, tools: { ...windows, cua: null } }, thread), {
    agent: false,
    ready: false,
  })
  assert.equal(macControl(state, { ...thread, kind: 'room' }), null)
  assert.equal(macControl(state, { ...thread, policy: { computer: 'off' } }), null)
  const project = { id: 'p', folder: '/demo', group_id: null, packs: [], policy: { native: false } }
  assert.equal(macControl({ ...state, projects: [project] }, { ...thread, policy: { native: true } }), null)
  const agent: Thread = { ...thread, policy: { computer: 'agent', engine: 'codex' } }
  assert.equal(macControl(state, agent), null)
  assert.deepEqual(macControl({ ...state, tools: { ...tools, geist: ['codex'] } }, agent), {
    agent: true,
    ready: true,
  })
})
