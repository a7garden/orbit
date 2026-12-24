import { test } from 'node:test'
import assert from 'node:assert/strict'
import { arrange, restore, destinations, windowLayout, windowTargets, moveTab } from '../shared/layout.ts'
import type { View } from '../shared/model.ts'

const state = {
  projects: [{ id: 'A' }, { id: 'Other' }],
  threads: [
    { project: 'A', name: 'one', id: 'c' },
    { project: 'A', id: 'archived', archived: 1 },
    { project: 'Other', id: 'hidden' },
  ],
  pages: [
    { project: 'A', id: 'p', name: 'Draft' },
    { project: 'Other', id: 'q', name: 'Elsewhere' },
  ],
} as unknown as View
const available = destinations(state, 'A')
test('one window strip merges a legacy layout once and keeps splits within the active project', () => {
  const targets = windowTargets(state)
  const saved = {
    tabs: ['project/A', 'page/p', 'thread/c'],
    visible: ['project/A', 'page/p'],
    focus: 'page/p',
    axis: 'rows',
    ratio: 40,
  }
  const first = windowLayout(
    ['project/Other', 'page/q', 'page/q', 'thread/archived', 'page/missing'],
    targets,
    'page/p',
    saved,
  )
  assert.deepEqual(first.tabs, ['project/Other', 'page/q', 'project/A', 'page/p', 'thread/c'])
  assert.deepEqual(first.layout, saved)
  const moved = moveTab(first.tabs, 'page/p', 'page/q')
  assert.deepEqual(moved, ['project/Other', 'page/p', 'page/q', 'project/A', 'thread/c'])
  const other = windowLayout(moved, targets, 'page/q', null)
  assert.deepEqual(other.layout?.tabs, ['project/Other', 'page/q'])
  assert.deepEqual(other.layout?.visible, ['page/q'])
  const after = windowLayout(
    moved.filter((k) => k !== 'project/A'),
    targets,
    'page/p',
    { ...saved, windowTabs: true },
  )
  assert.deepEqual(after.layout?.visible, ['page/p'])
  assert.deepEqual(after.tabs, ['project/Other', 'page/p', 'page/q', 'thread/c'])
  const away = windowLayout(after.tabs, targets, 'inbox/', null)
  assert.equal(away.layout, undefined)
  assert.deepEqual(away.tabs, after.tabs)
  assert.deepEqual(windowLayout(null, targets, 'thread/c', null).tabs, ['thread/c'])
})
test('layout reads only live pages and conversations owned by the project', () => {
  assert.deepEqual([...available.keys()], ['project/A', 'page/p', 'thread/c'])
  const dirty = {
    tabs: ['thread/c', 'page/q', 'page/p', 'page/p', 'thread/archived', {}, 'project/Other'],
    visible: ['thread/c', 'thread/hidden', 'page/p'],
    ratio: 600,
    focus: 'page/p',
  }
  const clean = restore(dirty, available, 'project/A')
  assert.deepEqual(clean, {
    tabs: ['thread/c', 'page/p', 'project/A'],
    visible: ['thread/c', 'project/A'],
    focus: 'project/A',
    axis: 'columns',
    ratio: 75,
  })
  assert.deepEqual(
    restore({ tabs: null, visible: 123, axis: 'x', ratio: 'invalid' }, available, 'thread/c'),
    { tabs: ['thread/c'], visible: ['thread/c'], focus: 'thread/c', ratio: 50, axis: 'columns' },
  )
})
test('moves, focus, split, resizing and closing survive layout round trips', () => {
  let l = restore(null, available, 'project/A')
  l = arrange(l, { type: 'split', key: 'thread/c', axis: 'rows' })
  l = arrange(l, { type: 'open', key: 'page/p' })
  l = arrange(l, { type: 'move', key: 'page/p', before: 'project/A' })
  l = arrange(l, { type: 'swap' })
  l = arrange(l, { type: 'resize', ratio: 13 })
  assert.deepEqual(l, {
    tabs: ['page/p', 'project/A', 'thread/c'],
    visible: ['thread/c', 'page/p'],
    focus: 'page/p',
    axis: 'rows',
    ratio: 25,
  })
  assert.deepEqual(restore(JSON.parse(JSON.stringify(l)), available, l.focus), l)
  l = arrange(l, { type: 'close', key: 'page/p' })
  assert.deepEqual(l.visible, ['thread/c'])
  assert.equal(l.focus, 'thread/c')
  assert.deepEqual(restore(l, available, l.focus).tabs, ['project/A', 'thread/c'])
  assert.deepEqual(arrange(l, { type: 'reset' }), restore(null, available, l.focus))
})

test('bots, rooms and personal sessions have closable tabs without a project layout', () => {
  const targets = windowTargets({
    ...state,
    threads: [
      ...state.threads,
      ...(['staff', 'room', 'project'] as const).map((kind) => ({
        id: kind,
        kind,
        name: kind,
        project: null,
      })),
    ] as View['threads'],
  })
  const bot = windowLayout([], targets, 'thread/staff', null)
  assert.equal(bot.layout, undefined)
  const room = windowLayout(bot.tabs, targets, 'thread/room', null)
  const split = windowLayout(room.tabs, targets, 'project/A', null)
  assert.deepEqual(split.layout?.tabs, ['project/A'])
  const next = windowLayout(
    split.tabs.filter((key) => key !== 'thread/staff'),
    targets,
    'thread/project',
    null,
  )
  assert.deepEqual(next.tabs, ['thread/room', 'project/A', 'thread/project'])
  assert.equal(targets.has('thread/staff'), true)
})
