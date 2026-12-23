// Explicit Pi extension for orbit SDK turns only. Relay just the two numeric
// OpenAI usage windows. No credentials, raw response data or headers leave Pi.
type MeterContext = { model?: { provider: string }; ui: { setStatus: (id: string, value: string) => void } }
type MeterAPI = {
  on(
    event: 'after_provider_response',
    handler: (event: { headers: Record<string, string> }, ctx: MeterContext) => void,
  ): void
  on(
    event: 'provider_stream_event',
    handler: (event: { provider: string; data: unknown }, ctx: MeterContext) => void,
  ): void
}
export default function meter(pi: MeterAPI, onUsage?: (windows: unknown[]) => void) {
  function emit(ctx: MeterContext, windows: unknown[]) {
    const safe = windows.flatMap((w) => {
      if (!w || typeof w !== 'object') return []
      const { used_percent, window_minutes, reset_at, resets_at = reset_at } = w as Record<string, unknown>
      if (
        ![used_percent, window_minutes, resets_at].every(
          (x) => typeof x === 'number' || (typeof x === 'string' && /^\d+(\.\d+)?$/.test(x)),
        )
      )
        return []
      return [
        { used: Number(used_percent), minutes: Number(window_minutes), resetAt: Number(resets_at) * 1000 },
      ]
    })
    if (safe.length && onUsage) onUsage(safe)
    else if (safe.length) ctx.ui.setStatus('orbit-meter', JSON.stringify(safe))
  }
  pi.on('after_provider_response', (event, ctx) => {
    if (ctx.model?.provider !== 'openai-codex') return
    const h = event.headers
    emit(
      ctx,
      ['primary', 'secondary'].map((k) => ({
        used_percent: h['x-codex-' + k + '-used-percent'],
        window_minutes: h['x-codex-' + k + '-window-minutes'],
        resets_at: h['x-codex-' + k + '-reset-at'],
      })),
    )
  })
  pi.on('provider_stream_event', (event, ctx) => {
    if (event.provider !== 'openai-codex') return
    const data = event.data as {
      type?: string
      rate_limits?: { primary?: unknown; secondary?: unknown }
    } | null
    if (data?.type === 'codex.rate_limits' && data.rate_limits)
      emit(ctx, [data.rate_limits.primary, data.rate_limits.secondary])
  })
}
