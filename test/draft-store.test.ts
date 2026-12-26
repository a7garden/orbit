import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  flushDrafts,
  persistDraft,
  persistQueuedDraft,
  restoreDrafts,
} from '../plugins/threads/draft-store.ts'

test('reopening waits for both draft writers, survives aborts and ignores obsolete writes', async (t) => {
  const writes: IDBTransaction[] = []
  const values = new Map<string, unknown>()
  const db = {
    transaction() {
      const tx = {
        objectStore: () => ({
          openCursor: () => {
            queueMicrotask(() => tx.oncomplete())
            return {}
          },
          put: (data: unknown, key: string) => values.set(key, data),
          delete: (key: string) => values.delete(key),
        }),
        oncomplete: () => {},
      }
      writes.push(tx as unknown as IDBTransaction)
      return tx
    },
  }
  const globals = {
    window: new EventTarget(),
    location: { hostname: '127.0.0.1' },
    sessionStorage: { getItem: () => 'test', setItem: () => {} },
    indexedDB: {
      open() {
        const request = { result: db, onsuccess: () => {} }
        queueMicrotask(() => request.onsuccess())
        return request
      },
    },
  }
  for (const [name, value] of Object.entries(globals)) {
    const prior = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { configurable: true, value })
    t.after(() => {
      if (prior) Object.defineProperty(globalThis, name, prior)
      else Reflect.deleteProperty(globalThis, name)
    })
  }
  const settle = (index: number, event: 'oncomplete' | 'onabort') =>
    writes[index][event]!.call(writes[index], new Event(event))
  await restoreDrafts(new Map())
  persistDraft('thread', { request: 'r', text: 'old' })
  persistDraft('thread', { request: 'r', text: '한글' })
  persistQueuedDraft('rev', '보류 중')
  assert.equal(values.size, 2)
  const pending = flushDrafts()
  settle(1, 'onabort')
  settle(2, 'oncomplete')
  settle(3, 'oncomplete')
  assert.equal(await pending, true)
  persistQueuedDraft('rev', '수정 중')
  settle(4, 'onabort')
  assert.equal(await flushDrafts(), false)
  persistQueuedDraft('rev', '수정 중')
  settle(5, 'oncomplete')
  assert.equal(await flushDrafts(), true)
  persistQueuedDraft('rev')
  settle(6, 'oncomplete')
  assert.equal(values.has('test:queued:rev'), false)
})
