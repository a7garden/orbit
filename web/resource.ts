import { useEffect, useState } from 'react'
export const clientHeaders = { 'X-Orbit-Client': '1' }
export async function getJSON<T>(path: string, signal?: AbortSignal): Promise<T> {
  const r = await fetch('/api/' + path, { headers: clientHeaders, signal })
  if (!r.ok) throw Error('정보를 불러오지 못했습니다.')
  return r.json()
}
// Contents follow the host change signal, not a timer. Never show another project's cached response.
export function useResource<T>(path: string | undefined, version: unknown) {
  const [response, update] = useState<{ path: string; data?: T; failed?: boolean }>()
  useEffect(() => {
    if (!path) return
    const ctrl = new AbortController()
    getJSON<T>(path, ctrl.signal)
      .then((data) => {
        if (!ctrl.signal.aborted) update({ path, data })
      })
      .catch(() => {
        if (!ctrl.signal.aborted) update({ path, failed: true })
      })
    return () => ctrl.abort()
  }, [path, version])
  return response?.path === path ? response : undefined
}
