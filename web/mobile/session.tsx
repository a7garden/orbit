import { useCallback, useEffect, useState } from 'react'
import type { Progress } from '../../shared/model.ts'
import { event, native, type Connection, type Snapshot } from './bridge.ts'
import { currentRun } from './inbox.ts'
import { problem } from './connection.tsx'

export type Destination = { thread: string; focus?: string }
export type Draft = { text: string; request: string; uncertain?: boolean; sending?: boolean }
export type Place = { run: string; offset: number; limit: number }
export function useSession(host: Connection, target: Destination | undefined, limit: number) {
  const [current, setCurrent] = useState<{ snapshot: Snapshot; thread?: string }>()
  const [live, stream] = useState<{ id: string; progress: Progress }>()
  const [error, fail] = useState('')
  const [revoked, revoke] = useState(false)
  const [attempt, bump] = useState(0)
  const [visible, active] = useState(true)
  const refresh = useCallback(() => bump((n) => n + 1), [])
  useEffect(() => {
    const pause = event('suspend', () => active(false))
    const resume = event('resume', () => {
      active(true)
      refresh()
    })
    return () => {
      pause()
      resume()
    }
  }, [refresh])
  const thread = target?.thread,
    focus = target?.focus
  useEffect(() => {
    if (revoked || !visible) return
    let disposed = false,
      retry: number | undefined
    async function update() {
      try {
        const snapshot = host.sample
          ? host.sample.snapshot(thread)
          : await native(
              'state',
              { ...(thread ? { thread } : {}), ...(focus ? { focus } : {}), limit },
              host.id,
            )
        if (disposed) return
        setCurrent({ snapshot, thread })
        fail('')
        const run = currentRun(snapshot, thread)
        if (!run) stream(undefined)
        if (host.sample) return
        // The host holds this request until the state changes. While a run is
        // visible it also sends a coalesced progress frame, not the entire feed.
        while (!disposed) {
          const result = await native(
            'watch',
            { version: snapshot.version, ...(run ? { run: run.id } : {}) },
            host.id,
          )
          if (disposed) return
          if (result.version !== snapshot.version) {
            refresh()
            return
          }
          if (result.progress && run) stream({ id: run.id, progress: result.progress })
        }
      } catch (e) {
        if (disposed) return
        fail(problem(e))
        if (e instanceof Error && e.message === 'revoked') {
          revoke(true)
          setCurrent(undefined)
          stream(undefined)
        } else retry = window.setTimeout(refresh, 5000)
      }
    }
    void update()
    return () => {
      disposed = true
      clearTimeout(retry)
      if (!host.sample) void native('pause', {}, host.id).catch(() => {})
    }
  }, [host.id, thread, focus, limit, attempt, refresh, visible, revoked])
  const state = current?.snapshot
  return {
    state,
    detail: current?.thread === thread ? state : undefined,
    live,
    error,
    refresh,
    revoked,
    online: !!state && !error && visible,
  }
}
