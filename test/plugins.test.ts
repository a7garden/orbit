import { test } from 'node:test'
import assert from 'node:assert/strict'
import { availablePanels, compilePlugins, enabledTools, plugins } from '../shared/plugins.ts'

test('a trusted plugin adds multiple independent views without replacing existing slots', () => {
  const registry = compilePlugins([
    ...plugins,
    {
      id: 'sample',
      contributes: [
        { slot: 'page', id: 'sample', title: '예시', activity: 'top' },
        { slot: 'panel', id: 'sample', title: '예시 패널' },
      ],
    },
  ])
  assert.equal(registry('page').at(-1)?.id, 'sample')
  assert.equal(registry('panel').at(-1)?.id, 'sample')
  assert.equal(
    availablePanels(true, true).some((p) => String(p.id) === 'sample'),
    false,
  )
})

test('reject ambiguous plugin ids, routes, and slash commands before rendering', () => {
  assert.throws(() => compilePlugins([...plugins, plugins[0]]), /plugin:activity/)
  assert.throws(
    () =>
      compilePlugins([
        { id: 'extra', contributes: [{ slot: 'panel', id: 'extra', title: 'x', slash: 'stop' }] },
      ]),
    /slash:stop/,
  )
  assert.throws(
    () =>
      compilePlugins([...plugins, { id: 'extra', contributes: [{ slot: 'page', id: 'inbox', title: 'x' }] }]),
    /page:inbox/,
  )
  assert.throws(
    () =>
      compilePlugins([
        ...plugins,
        { id: 'extra', contributes: [{ slot: 'panel', id: 'extra', title: 'x', slash: 'threads' }] },
      ]),
    /slash:threads/,
  )
  assert.throws(
    () => compilePlugins([{ id: 'extra', contributes: [{ slot: 'page', id: 'setup', title: 'x' }] }]),
    /Reserved/,
  )
  assert.throws(() => compilePlugins([{ id: '../local', contributes: [] }]), /Invalid/)
})

test('file and live-session panel availability are independent', () => {
  const ids = (project: boolean, live: boolean) => availablePanels(project, live).map((p) => p.id)
  assert.deepEqual(ids(false, false), ['info', 'history'])
  assert.deepEqual(ids(true, false), ['info', 'files', 'history'])
  assert.deepEqual(ids(false, true), ['info', 'history', 'browser', 'terminal'])
  assert.deepEqual(ids(true, true), ['info', 'files', 'history', 'browser', 'terminal'])
})

test('Durable activates only registered and allowed tools; empty and restricted never fall back', () => {
  assert.deepEqual(enabledTools(false), ['read', 'write', 'edit', 'bash'])
  assert.deepEqual(enabledTools(false, ['unknown', 'read', 'read']), ['read'])
  assert.deepEqual(enabledTools(false, []), [])
  assert.deepEqual(enabledTools(true, ['bash']), [])
  assert.deepEqual(enabledTools(true), [])
})
