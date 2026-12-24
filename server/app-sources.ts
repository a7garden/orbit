import { createHash } from 'node:crypto'
import { appBundle, packageSource, marketplace } from '../plugins/studio/contract.ts'
import { InputError } from './input-error.ts'

// Only read the public Orbit document. No source checkout, install hooks, credentials,
// arbitrary URLs, redirects, host code or package manager subprocesses.
export function packageURL(source: string) {
  if (!packageSource.safeParse(source).success)
    throw new InputError('npm:패키지 또는 github:소유자/저장소 형식이어야 합니다.')
  const [kind, slug] = source.split(':')
  if (kind === 'npm') return 'https://cdn.jsdelivr.net/npm/' + slug + '/orbit.json'
  const [repo, ref] = slug.split('#')
  return 'https://raw.githubusercontent.com/' + repo + '/' + (ref ?? 'HEAD') + '/orbit.json'
}
async function fetchDocument(source: string, get = fetch) {
  const url = packageURL(source)
  try {
    const response = await get(url, {
      signal: AbortSignal.timeout(9000),
      redirect: 'error',
      credentials: 'omit',
      headers: { Accept: 'application/json' },
    })
    if (!response.ok || !response.body) throw Error()
    const reader = response.body.getReader()
    const parts: Uint8Array[] = []
    let bytes = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > 240 * 1024) {
        await reader.cancel()
        throw Error()
      }
      parts.push(value)
    }
    return JSON.parse(Buffer.concat(parts).toString('utf8')) as unknown
  } catch {
    throw new InputError(
      '공개된 orbit.json을 읽지 못했습니다. 주소와 패키지 형식, 240 KiB 제한을 확인하세요.',
    )
  }
}
export async function fetchChannel(source: string, get = fetch) {
  const result = marketplace.safeParse(await fetchDocument(source, get))
  if (!result.success) throw new InputError('orbit-catalog/1 형식의 목록이 아닙니다.')
  return result.data
}
export async function fetchPackage(source: string, get = fetch) {
  const parsed = appBundle.safeParse(await fetchDocument(source, get))
  if (!parsed.success) throw new InputError('orbit-app/1 형식의 앱이 아닙니다.')
  const bundle = parsed.data
  const version = createHash('sha256').update(JSON.stringify(bundle)).digest('hex')
  return { bundle, source, version }
}
