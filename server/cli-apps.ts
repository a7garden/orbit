import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { pageTool } from '../plugins/work-pages/tools.ts'
import type { PageBridge } from './page-bridge.ts'

// One loopback MCP endpoint per CLI turn. It has no project or tool selector
// beyond the capabilities already issued to that turn. Never forward CLI errors.
export async function serveApps(bridge: PageBridge, signal: AbortSignal) {
  const secret = randomUUID()
  const tools = bridge.tools.map((name) => {
    const tool = pageTool(name, () => {}, '')
    return { name, description: tool.description, inputSchema: tool.parameters }
  })
  let task = 0,
    closed = false,
    host = ''
  const server = createServer({ requestTimeout: 10000 }, async (req, res) => {
    const deny = (code: number) => {
      res.writeHead(code)
      res.end()
    }
    if (
      closed ||
      signal.aborted ||
      req.headers.host !== host ||
      req.headers.origin ||
      req.headers.authorization !== 'Bearer ' + secret
    )
      return deny(403)
    if (req.url !== '/mcp' || req.method !== 'POST') return deny(405)
    try {
      let raw = ''
      req.setEncoding('utf8')
      for await (const data of req) {
        raw += data
        if (raw.length > 262144) return deny(413)
      }
      const { method, id, params } = JSON.parse(raw)
      if (id === undefined) return deny(202)
      if (typeof id !== 'string' && typeof id !== 'number') return deny(400)
      let result
      if (method === 'initialize')
        result = {
          protocolVersion: ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25'].includes(
            params?.protocolVersion,
          )
            ? params.protocolVersion
            : '2025-06-18',
          capabilities: { tools: {} },
          serverInfo: { name: 'orbit', version: '1' },
        }
      else if (method === 'ping') result = {}
      else if (method === 'tools/list') result = { tools }
      else if (method === 'tools/call') {
        const tool = tools.find((t) => t.name === params?.name)
        if (!tool || closed || signal.aborted) return deny(403)
        try {
          const text = bridge.invoke({
            type: 'page-tool',
            task: ++task,
            tool: tool.name,
            args: params.arguments ?? {},
          })
          result = { content: [{ type: 'text', text }] }
        } catch {
          result = {
            isError: true,
            content: [{ type: 'text', text: '작업 페이지 권한, 입력 또는 리비전을 확인하세요.' }],
          }
        }
      }
      res.setHeader('Content-Type', 'application/json')
      res.end(
        JSON.stringify({
          jsonrpc: '2.0',
          id,
          ...(result ? { result } : { error: { code: -32601, message: 'Unknown method' } }),
        }),
      )
    } catch {
      deny(400)
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw Error('MCP listen failed')
  host = '127.0.0.1:' + address.port
  const url = 'http://' + host + '/mcp'
  const close = () => {
    closed = true
    server.close()
    server.closeAllConnections()
  }
  return {
    url,
    secret,
    close,
    args(engine: string) {
      return engine === 'claude'
        ? [
            '--mcp-config',
            JSON.stringify({
              mcpServers: {
                orbit: { type: 'http', url, headers: { Authorization: 'Bearer ${ORBIT_TURN_KEY}' } },
              },
            }),
          ]
        : [
            '-c',
            `mcp_servers.orbit.url="${url}"`,
            '-c',
            'mcp_servers.orbit.bearer_token_env_var="ORBIT_TURN_KEY"',
          ]
    },
  }
}
