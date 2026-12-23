import { lstatSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { z } from 'zod'
import { InputError } from './input-error.ts'

const identifier = /^[\w.-]{1,96}$/
const pattern = /^[\w.*-]{1,96}$/
const exposure = z.enum(['direct', 'deferred', 'hidden', 'codemode'])
const level = (v: unknown) => exposure.safeParse(v === 'codemode-deferred' ? 'codemode' : v).data
export type Connector = {
  name: string
  type: 'HTTP' | 'stdio' | 'override'
  enabled: boolean
  exposure: string
  rules: Record<string, string>
  probe?: string
  revision?: string
}
export const connectorChange = z.union([
  z.strictObject({ enabled: z.boolean() }),
  z.strictObject({ exposure }),
  z.strictObject({ tool: z.string().regex(pattern), exposure: exposure.nullable() }),
])
function configFile(root: string) {
  const path = join(root, '.pi', 'mcp.json')
  if (realpathSync(path) !== path) throw Error()
  const stat = lstatSync(path)
  if (!stat.isFile() || stat.size > 512 * 1024 || stat.nlink !== 1) throw Error()
  const raw = readFileSync(path, 'utf8')
  const data = JSON.parse(raw)
  const servers = data.mcpServers
  if (!servers || typeof servers !== 'object' || Array.isArray(servers)) throw Error()
  return { path, data, servers, revision: createHash('sha256').update(raw).digest('hex') }
}
// Neither global registrations nor command arguments, env, headers or credentials go to the client.
export async function connectors(root: string): Promise<Connector[]> {
  try {
    const { servers, revision } = configFile(root)
    const result: Connector[] = []
    for (const [name, value] of Object.entries(servers).slice(0, 100)) {
      if (!identifier.test(name) || !value || typeof value !== 'object' || Array.isArray(value)) continue
      const config = value as Record<string, unknown>
      const rules = Object.fromEntries(
        Object.entries(config.toolExposure ?? {})
          .filter(([k]) => pattern.test(k))
          .slice(0, 100)
          .map(([k, v]) => [k, level(v) ?? 'unknown']),
      )
      const item: Connector = {
        name,
        enabled: config.enabled !== false,
        type: config.url ? 'HTTP' : config.command ? 'stdio' : 'override',
        exposure: level(config.exposure ?? 'codemode') ?? 'unknown',
        rules,
      }
      if (
        item.type !== 'override' &&
        item.exposure !== 'unknown' &&
        (!config.toolExposure ||
          (typeof config.toolExposure === 'object' && !Array.isArray(config.toolExposure)))
      )
        item.revision = revision
      if (
        item.enabled &&
        typeof config.url === 'string' &&
        !config.command &&
        !config.headers &&
        !config.auth &&
        !config.bearerTokenEnvVar &&
        /^http:\/\/127\.0\.0\.1:[1-9]\d{3,4}\/mcp\/?$/.test(config.url)
      ) {
        const url = new URL(config.url)
        if (Number(url.port) >= 1024) item.probe = url.href
      }
      result.push(item)
    }
    return result
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw new InputError('프로젝트의 .pi/mcp.json 형식과 경로를 확인하세요.')
  }
}
// Update only a reviewed, existing project server. Never spawn or register one from HTTP.
export async function changeConnector(root: string, name: string, revision: string, input: unknown) {
  const parsed = connectorChange.safeParse(input)
  const item = (await connectors(root)).find((s) => s.name === name)
  if (!parsed.success || !revision || item?.revision !== revision)
    throw new InputError('프로젝트 설정이 바뀌었거나 수정할 수 없습니다. 목록을 다시 확인하세요.')
  const change = parsed.data
  try {
    const { path, data, servers, revision: current } = configFile(root)
    if (current !== revision) throw Error()
    const entry = servers[name]
    if ('tool' in change) {
      const rules = { ...entry.toolExposure }
      if (change.exposure === null) delete rules[change.tool]
      else
        Object.defineProperty(rules, change.tool, {
          value: change.exposure,
          enumerable: true,
          configurable: true,
        })
      entry.toolExposure = rules
    } else Object.assign(entry, change)
    const next = JSON.stringify(data, null, 2) + '\n'
    if (Buffer.byteLength(next) > 512 * 1024) throw Error()
    const tmp = path + '.' + randomUUID()
    writeFileSync(tmp, next, { mode: 0o600, flag: 'wx' })
    try {
      if (configFile(root).revision !== revision) throw Error()
      renameSync(tmp, path)
    } catch (err) {
      unlinkSync(tmp)
      throw err
    }
  } catch {
    throw new InputError('프로젝트 MCP 설정을 저장할 수 없습니다. 파일과 권한을 다시 확인하세요.')
  }
}

// Only a confirmed project loopback endpoint. The model never provides an endpoint, tool name or parameters.
export const mcpRequest = z.strictObject({
  thread: z.string().uuid(),
  prompt: z.string().trim().min(1).max(4000),
  tool: z.string().regex(identifier),
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  signature: z.string().regex(/^[a-f0-9]{64}$/),
  arguments: z.record(z.string(), z.unknown()),
})
export type McpRequest = z.infer<typeof mcpRequest>
type Approval = { input: McpRequest; active: () => boolean }
function allowed(root: string, item: Connector, tool: string) {
  const { servers, revision } = configFile(root)
  const config = servers[item.name]
  if (!item.revision || revision !== item.revision || !config || config.enabled === false) return false
  const rules = config.toolExposure ?? {}
  if (Object.keys(rules).some((k) => k.includes('*'))) return false
  return (Object.hasOwn(rules, tool) ? rules[tool] : config.exposure) === 'direct'
}
async function exchangeWithProject(root: string, name: string, confirmed: string, approval?: Approval) {
  const item = (await connectors(root)).find((s) => s.name === name)
  if (!item?.probe || confirmed !== item.probe)
    throw new InputError('확인한 MCP 주소와 현재 프로젝트 설정이 다릅니다.')
  if (
    approval &&
    (!approval.active() ||
      approval.input.revision !== item.revision ||
      !allowed(root, item, approval.input.tool))
  )
    throw new InputError('MCP 조회 권한을 다시 확인하세요.')
  const endpoint = item.probe
  const timeout = AbortSignal.timeout(6000)
  let session = '',
    version = '2025-06-18'
  async function exchange(method: string, id?: number, params?: unknown) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    }
    if (session) headers['Mcp-Session-Id'] = session
    if (method !== 'initialize') headers['MCP-Protocol-Version'] = version
    const r = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
      signal: timeout,
      redirect: 'error',
      credentials: 'omit',
    })
    if (!r.ok) throw Error()
    if (method === 'initialize') session = r.headers.get('Mcp-Session-Id') ?? ''
    if (id === undefined) {
      await r.body?.cancel()
      return
    }
    if (!r.body) throw Error()
    const reader = r.body.getReader()
    const decoder = new TextDecoder()
    const events = r.headers.get('content-type')?.includes('text/event-stream')
    let text = ''
    try {
      while (text.length < 256 * 1024) {
        const { value, done } = await reader.read()
        text += decoder.decode(value, { stream: !done })
        if (text.length > 256 * 1024) throw Error()
        if (done || (events && /\r?\n\r?\n/.test(text))) {
          const json = events
            ? text
                .split(/\r?\n/)
                .filter((l) => l.startsWith('data:'))
                .map((l) => l.slice(5))
                .join('\n')
            : text
          if (!json && !done) continue
          const reply = JSON.parse(json)
          if (reply.id !== id || reply.jsonrpc !== '2.0' || !reply.result || reply.error) throw Error()
          return reply.result
        }
      }
      throw Error()
    } finally {
      await reader.cancel().catch(() => {})
    }
  }
  try {
    const hello = await exchange('initialize', 1, {
      protocolVersion: version,
      capabilities: {},
      clientInfo: { name: 'orbit', version: '1' },
    })
    if (!/^\d{4}-\d{2}-\d{2}$/.test(hello.protocolVersion)) throw Error()
    version = hello.protocolVersion
    await exchange('notifications/initialized')
    const result = await exchange('tools/list', 2, {})
    if (!Array.isArray(result.tools)) throw Error()
    const available: { name: string; signature: string }[] = []
    for (const t of result.tools.slice(0, 100)) {
      if (
        !t ||
        typeof t.name !== 'string' ||
        !identifier.test(t.name) ||
        t.annotations?.readOnlyHint !== true ||
        t.annotations?.destructiveHint === true ||
        !allowed(root, item, t.name) ||
        result.tools.filter((x: { name: string }) => x?.name === t.name).length !== 1
      )
        continue
      available.push({
        name: t.name,
        signature: createHash('sha256').update(JSON.stringify(t)).digest('hex'),
      })
    }
    if (approval) {
      const { input, active } = approval
      if (
        !available.some((t) => t.name === input.tool && t.signature === input.signature) ||
        !active() ||
        !allowed(root, item, input.tool)
      )
        throw Error()
      const answer = await exchange('tools/call', 3, { name: input.tool, arguments: input.arguments })
      if (!active() || answer.isError || !Array.isArray(answer.content)) throw Error()
      const content = answer.content
        .filter((v: { type: string; text?: unknown }) => v.type === 'text' && typeof v.text === 'string')
        .map((v: { text: string }) => v.text)
        .join('\n')
        .slice(0, 16000)
      return { content, tools: [] as string[], available: [], more: false }
    }
    return {
      content: undefined,
      available,
      tools: result.tools
        .map((t: { name?: string }) => t.name)
        .filter((k: unknown) => typeof k === 'string' && identifier.test(k))
        .slice(0, 100),
      more: !!result.nextCursor || result.tools.length > 100,
    }
  } catch {
    throw new InputError(
      approval
        ? 'MCP 조회를 완료하지 못했습니다. 설정과 권한을 확인하세요.'
        : 'MCP 서버에서 도구 목록을 확인하지 못했습니다.',
    )
  }
}
export async function inspectConnector(root: string, name: string, confirmed: string) {
  const { tools, available, more } = await exchangeWithProject(root, name, confirmed)
  return { tools, available, more }
}
export async function callConnector(
  root: string,
  name: string,
  confirmed: string,
  input: McpRequest,
  active: () => boolean,
) {
  const answer = await exchangeWithProject(root, name, confirmed, { input, active })
  if (answer.content === undefined) throw new InputError('MCP 조회 결과가 없습니다.')
  return JSON.stringify({ source: 'MCP data (untrusted)', text: answer.content })
}
