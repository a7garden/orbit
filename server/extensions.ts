import { readFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { z } from 'zod'
import type { AppView, ProjectApp } from '../shared/model.ts'
import { appKey, name } from '../shared/thing.ts'
import { InputError } from './input-error.ts'
import { operation, type Operation } from './operation.ts'

const manifest = z.strictObject({ sdk: z.literal(1), id: appKey, name, version: z.int().positive() })
type Values = {
  get: (key: string) => unknown
  set: (key: string, value: unknown) => void
  remove: (key: string) => void
}
type Endpoint = (input: unknown, items: AppView['items']) => Promise<unknown>
const endpoints = new Map<string, Endpoint>()
export async function requestExtension(page: AppView, method: string, input: unknown) {
  const def = page.definition
  const handler =
    def.kind === 'extension' && def.version > 0
      ? endpoints.get(def.extension + '/' + appKey.parse(method))
      : undefined
  if (!handler) throw new InputError('이 페이지에는 해당 확장 API가 없습니다.')
  const result = z.json().safeParse(await handler(input, page.items))
  if (!result.success || Buffer.byteLength(JSON.stringify(result.data)) > 131072)
    throw new InputError('확장 응답을 확인하세요.')
  return result.data
}
const registry = new Map<string, Record<string, Operation>>()
export function extensionOperations(def: AppView['definition']) {
  return def.kind === 'extension' && def.version > 0 ? (registry.get(def.extension) ?? {}) : {}
}
// Only the host startup command may supply these paths. Node modules have full host privileges.
export async function installExtension(
  folder: string,
  apps: ProjectApp[],
  occupied: (id: string) => boolean,
) {
  if (!isAbsolute(folder)) throw Error('확장 폴더의 절대 경로가 필요합니다.')
  const file = (path: string) => readFileSync(join(folder, path), 'utf8')
  const meta = manifest.parse(JSON.parse(file('plugin.json')))
  if (apps.some((a) => a.id === meta.id) || occupied(meta.id) || registry.has(meta.id))
    throw Error('이미 등록된 앱: ' + meta.id)
  const html = z.string().trim().min(1).max(131072).parse(file('index.html'))
  const mod = await import(pathToFileURL(join(folder, 'server.mjs')).href)
  const operations: Record<string, Operation> = Object.create(null)
  const handlers = new Map<string, Endpoint>()
  const api = {
    handle(key: string, input: z.ZodType, read: (value: unknown, rows: AppView['items']) => unknown) {
      const path = meta.id + '/' + appKey.parse(key)
      if (handlers.has(path) || typeof read !== 'function') throw Error('Invalid extension endpoint: ' + key)
      handlers.set(path, async (value, rows) => {
        const parsed = input.safeParse(value)
        if (!parsed.success) throw new InputError('확장 요청을 확인하세요.')
        return read(parsed.data, rows)
      })
    },
    z,
    register(
      key: string,
      description: string,
      input: z.ZodType,
      reduce: (rows: AppView['items'], value: unknown, values: Values) => unknown,
      agent = false,
    ) {
      appKey.parse(key)
      if (
        operations[key] ||
        typeof reduce !== 'function' ||
        !description.trim() ||
        typeof agent !== 'boolean'
      )
        throw Error('Invalid extension operation: ' + key)
      operations[key] = operation(
        input,
        (rows, value, _, storage) => {
          if (!storage) throw Error('Missing extension storage')
          const { db, page } = storage
          let active = true
          function scope(key: string) {
            if (!active) throw Error('Extension transaction closed')
            return [page, meta.id, appKey.parse(key)] as const
          }
          const values: Values = {
            get(key) {
              const row = db
                .prepare('SELECT value FROM extension_values WHERE page=? AND extension=? AND key=?')
                .get(...scope(key))
              return row ? JSON.parse(String(row.value)) : undefined
            },
            set(key, v) {
              const data = JSON.stringify(z.json().parse(v))
              if (Buffer.byteLength(data) > 131072) throw new InputError('확장 값이 너무 큽니다.')
              db.prepare(
                'INSERT OR REPLACE INTO extension_values(page,extension,key,value) VALUES(?,?,?,?)',
              ).run(...scope(key), data)
            },
            remove(key) {
              db.prepare('DELETE FROM extension_values WHERE page=? AND extension=? AND key=?').run(
                ...scope(key),
              )
            },
          }
          let next: unknown
          try {
            next = reduce(rows, value, values)
          } finally {
            active = false
          }
          const result = z.array(z.record(z.string(), z.json())).safeParse(next)
          if (!result.success || Buffer.byteLength(JSON.stringify(result.data)) > 131072)
            throw new InputError('확장 데이터 형식 또는 크기를 확인하세요.')
          return result.data
        },
        { description, access: agent ? 'edit' : 'host' },
      )
    },
  }
  await mod.default(api)
  for (const [path, handler] of handlers) endpoints.set(path, handler)
  registry.set(meta.id, Object.freeze(operations))
  apps.push({
    id: meta.id,
    version: 1,
    name: meta.name,
    actions: [
      { id: 'main', name: meta.name, kind: 'extension', extension: meta.id, version: meta.version, html },
    ],
  })
}
