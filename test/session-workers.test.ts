import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import type { ChildProcess } from 'node:child_process'
import { SessionWorkers, workerScope } from '../server/session-workers.ts'

function worker(pid: number) {
  return Object.assign(new EventEmitter(), {
    pid,
    connected: true,
    killed: false,
    exitCode: null,
    signalCode: null,
    kill() {
      this.killed = true
      return true
    },
  }) as unknown as ChildProcess
}

test('idle workers are exclusive leases, bounded, and expire only while idle', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const pool = new SessionWorkers(100, 2)
  const a = worker(1),
    b = worker(2),
    c = worker(3)
  pool.park('a', 'scope', a)
  assert.equal(pool.take('b', 'scope'), undefined)
  assert.equal(pool.take('a', 'scope'), a)
  assert.equal(pool.take('a', 'scope'), undefined)
  t.mock.timers.tick(101)
  assert.equal(a.killed, false)
  pool.park('a', 'scope', a)
  pool.park('b', 'scope', b)
  pool.park('c', 'scope', c)
  assert.equal(a.killed, true)
  assert.equal(pool.pid('b'), 2)
  assert.equal(pool.take('c', 'scope'), c)
  t.mock.timers.tick(100)
  assert.equal(b.killed, true)
  assert.equal(c.killed, false)
  pool.park('c', 'scope', c)
  pool.clear()
  assert.equal(c.killed, true)
  assert.equal(c.listenerCount('close'), 0)
})

test('closed, disconnected, changed directory and restricted workers are never reused', () => {
  const pool = new SessionWorkers()
  const scope = workerScope('.', false)
  for (const next of [workerScope('server', false), workerScope('.', true)]) {
    const child = worker(1)
    pool.park('a', scope, child)
    assert.equal(pool.take('a', next), undefined)
    assert.equal(child.killed, true)
  }
  const child = worker(2)
  pool.park('a', scope, child)
  child.emit('close')
  assert.equal(pool.pid('a'), undefined)
  const hot = worker(4)
  for (let i = 0; i < 31; i++) {
    pool.park('hot', scope, hot)
    assert.equal(pool.take('hot', scope), hot)
  }
  pool.park('hot', scope, hot)
  assert.equal(hot.killed, true)
  const lost = worker(3)
  pool.park('a', scope, lost)
  Object.assign(lost, { connected: false })
  assert.equal(pool.take('a', scope), undefined)
})
