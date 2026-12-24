import type { Progress } from '../shared/model.ts'

// Each connection begins with the current snapshot, not a delta. Keep the last
// good frame until a replacement arrives. Only the run's phase ends the watch.
export function watchProgress(
  id: string,
  update: (progress: Progress) => void,
  reconnecting: (waiting: boolean) => void,
  request = fetch,
) {
  const controller = new AbortController()
  const { signal } = controller
  let retry: ReturnType<typeof setTimeout> | undefined
  let delay = 400

  async function connect() {
    const started = Date.now()
    try {
      const response = await request('/api/progress/' + id, {
        headers: { 'X-Orbit-Client': '1' },
        cache: 'no-store',
        signal,
      })
      if (!response.ok || !response.body) return
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
      let buffer = ''
      try {
        while (!signal.aborted) {
          const { done, value } = await reader.read()
          if (done || signal.aborted) return
          buffer += value
          const lines = buffer.split('\n')
          buffer = lines.pop()!
          if (lines.length) {
            update(JSON.parse(lines.at(-1)!))
            reconnecting(false)
          }
        }
      } finally {
        void reader.cancel().catch(() => {})
      }
    } catch {
      // A short read, a dropped connection or an unavailable worker may recover.
    } finally {
      if (!signal.aborted) {
        if (Date.now() - started > 5000) delay = 400
        retry = setTimeout(() => {
          reconnecting(true)
          void connect()
        }, delay)
        delay = Math.min(6000, delay * 2)
      }
    }
  }
  void connect()
  return () => {
    clearTimeout(retry)
    controller.abort()
  }
}
