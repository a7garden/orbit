// Open the presence stream lazily: most pages need only durable state updates.
export function liveChannel(project: string, target: string, release: string, port: MessagePort) {
  const ctrl = new AbortController()
  const frame = crypto.randomUUID()
  let value: unknown = null
  let watching = false,
    errors = 0,
    connected = false
  let timer: number | undefined
  const post = (type: string, value?: unknown) =>
    fetch('/api/studio/live', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Orbit-Client': '1' },
      body: JSON.stringify({ type, frame, project, target, release, value, visible: !document.hidden }),
      signal: ctrl.signal,
    })
  function schedule() {
    if (!connected || timer !== undefined) return
    timer = window.setTimeout(() => {
      timer = undefined
      void post('set', value).catch(() => {})
    }, 120)
  }
  async function watch() {
    if (watching) return
    watching = true
    try {
      const response = await post('watch')
      if (!response.ok || !response.body) return
      const stream = response.body.pipeThrough(new TextDecoderStream()).getReader()
      connected = true
      if (value !== null) schedule()
      let buffer = ''
      for (;;) {
        const chunk = await stream.read()
        if (chunk.done) break
        buffer += chunk.value
        const lines = buffer.split('\n')
        buffer = lines.pop()!
        for (const line of lines)
          if (line)
            port.postMessage({
              peers: JSON.parse(line).map((p: { frame: string }) => ({ ...p, me: p.frame === frame })),
            })
      }
    } catch {
      /* changing page or server restart */
    } finally {
      connected = false
      watching = false
      if (!ctrl.signal.aborted) port.postMessage({ peers: [] })
    }
  }
  document.addEventListener('visibilitychange', schedule)
  return {
    receive(kind: string, next: unknown) {
      if (kind === 'error') {
        if (++errors <= 5 && typeof next === 'string') void post('error', next.slice(0, 400)).catch(() => {})
        return
      }
      if (kind !== 'watch' && kind !== 'set') return
      if (kind === 'set') {
        try {
          if (JSON.stringify(next ?? null).length > 4096) return
        } catch {
          return
        }
        value = next ?? null
        schedule()
      }
      void watch()
    },
    close() {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', schedule)
      ctrl.abort()
    },
  }
}
