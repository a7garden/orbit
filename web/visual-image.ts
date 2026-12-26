import type { VisualSource } from '../shared/visual.ts'

// Only the host resolves the reference against a completed turn. The client
// never writes an assistant-supplied URL into the src of an image.
export function visualPng({ data }: { data: string }) {
  if (typeof data !== 'string' || !data.startsWith('iVBORw0KGgo') || data.length > 4200000)
    throw Error('Invalid preview')
  return 'data:image/png;base64,' + data
}
export async function desktopVisual(run: string, source: VisualSource) {
  const response = await fetch('/api/visual', {
    method: 'POST',
    redirect: 'error',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'X-Orbit-Client': '1' },
    body: JSON.stringify({ run, source }),
  })
  if (!response.ok) throw Error('Unavailable preview')
  return visualPng(await response.json())
}
