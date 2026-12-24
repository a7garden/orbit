import type { Command, View } from '../shared/model.ts'

// The POST may have committed even when its reply was lost. A missing row is
// not proof of rejection: keep the draft and its request ID, never replay it.
export async function confirmDelivery(command: Extract<Command, { type: 'message.send' }>, read = fetch) {
  const query = new URLSearchParams({ thread: command.thread, focus: command.request, limit: '1' })
  try {
    const response = await read('/api/state?' + query, {
      headers: { 'X-Orbit-Client': '1' },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) return false
    const view: Pick<View, 'runs'> = await response.json()
    return view.runs.some(
      (row) => row.id === command.request && row.thread === command.thread && row.prompt === command.prompt,
    )
  } catch {
    return false
  }
}
