import type { ChildProcess } from 'node:child_process'
import { statSync } from 'node:fs'
import { resolve } from 'node:path'

// Only quiescent Durable processes enter the cache. Never transfer a process between sessions.
type Entry = { child: ChildProcess; scope: string; timer: NodeJS.Timeout; remove: () => void }
export function workerScope(cwd: string, restricted: boolean) {
  const { dev, ino } = statSync(cwd, { bigint: true })
  return JSON.stringify([resolve(cwd), String(dev), String(ino), restricted])
}
export class SessionWorkers {
  #idle = new Map<string, Entry>()
  // Bound lifetime even for continuously active sessions with third-party SDK extensions.
  #turns = new WeakMap<ChildProcess, number>()
  #ttl: number
  #limit: number
  constructor(ttl = 60000, limit = 4) {
    this.#ttl = ttl
    this.#limit = limit
  }
  setTTL(ms: number) {
    if (ms === this.#ttl) return
    this.clear()
    this.#ttl = ms
  }
  pid(session: string) {
    return this.#idle.get(session)?.child.pid
  }
  take(session: string, scope: string) {
    const entry = this.#idle.get(session)
    if (!entry) return
    entry.remove()
    const { child } = entry
    if (
      entry.scope === scope &&
      child.connected &&
      !child.killed &&
      child.exitCode === null &&
      child.signalCode === null
    )
      return child
    child.kill('SIGKILL')
  }
  park(session: string, scope: string, child: ChildProcess) {
    const count = (this.#turns.get(child) ?? 0) + 1
    this.#turns.set(child, count)
    if (count >= 32 || !child.connected || child.killed || this.#limit <= 0 || this.#ttl <= 0) {
      child.kill('SIGKILL')
      return
    }
    this.evict(session)
    while (this.#idle.size >= this.#limit) this.evict(this.#idle.keys().next().value!)
    const remove = () => {
      clearTimeout(timer)
      child.off('close', remove)
      this.#idle.delete(session)
    }
    const timer = setTimeout(() => this.evict(session), this.#ttl).unref()
    child.once('close', remove)
    this.#idle.set(session, { child, scope, timer, remove })
  }
  evict(session: string) {
    const entry = this.#idle.get(session)
    if (!entry) return
    entry.remove()
    entry.child.kill('SIGKILL')
  }
  clear() {
    for (const session of this.#idle.keys()) this.evict(session)
  }
}
