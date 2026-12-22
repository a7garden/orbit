import { parseArgs } from 'node:util'
import { chatConsole } from './console.ts'
import { doctor } from './tools.ts'
import { agentInput } from '../shared/browser.ts'
import { command } from '../shared/model.ts'

const usage =
  'orbit [--port PORT] doctor|state|updates|update|bots|rooms|room NAME BOT_ID BOT_ID ...|offers|accept ID|dismiss ID|projects|inbox|automations|browser ID inspect|chat ID|send ID MESSAGE|run ID|command --json JSON'
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { port: { type: 'string' }, json: { type: 'string' }, help: { type: 'boolean', short: 'h' } },
})
if (values.help || positionals[0] === 'help') {
  console.log(usage)
  process.exit(0)
}
const port = Number(values.port ?? process.env.ORBIT_PORT ?? 47821)
if (!Number.isSafeInteger(port) || port < 1024 || port > 65535) throw Error('Invalid port')
const [action, target, ...args] = positionals

async function call(body?: unknown) {
  const statePath = action === 'chat' ? 'state?thread=' + encodeURIComponent(target) : 'state'
  const response = await fetch('http://127.0.0.1:' + port + '/api/' + (body ? 'commands' : statePath), {
    method: body ? 'POST' : 'GET',
    headers: { 'X-Orbit-Client': '1', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(command.parse(body)) : undefined,
    redirect: 'error',
  })
  const data = await response.json()
  if (!response.ok) throw Error(data.error)
  return data
}

async function main() {
  switch (action) {
    case 'doctor':
      return doctor()
    case 'browser': {
      if (!/^[0-9a-f-]{36}$/.test(target)) throw Error('대화 ID가 필요합니다.')
      const [action, option, ...rest] = args
      const data = agentInput.parse(
        action === 'click'
          ? { action, role: option, name: rest.join(' ') }
          : action === 'scroll'
            ? { action, direction: option }
            : { action },
      )
      const response = await fetch('http://127.0.0.1:' + port + '/api/browser/' + target, {
        method: 'POST',
        headers: { 'X-Orbit-Client': '1', 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
        redirect: 'error',
      })
      const result = await response.json()
      if (!response.ok) throw Error(result.error)
      return result
    }
    case 'chat':
      return chatConsole('http://127.0.0.1:' + port, target, call)
    case 'state':
      return call()
    case 'offers':
      return (await call()).runs.flatMap(
        (r: { offers?: import('../shared/model.ts').BotOffer[] }) =>
          r.offers?.filter((o) => o.status === 'pending') ?? [],
      )
    case 'accept':
      return call({ type: 'offer.accept', id: target })
    case 'dismiss':
      return call({ type: 'offer.dismiss', id: target })
    case 'rooms':
      return (await call()).threads.filter((t: { kind: string }) => t.kind === 'room')
    case 'room':
      return call({ type: 'room.add', name: target, members: positionals.slice(2) })
    case 'bots':
    case 'staff':
      return (await call()).threads.filter((t: { kind: string }) => t.kind === 'staff')
    case 'projects':
      return (await call()).projects
    case 'inbox':
      return (await call()).runs.filter((r: { unread: number }) => r.unread)
    case 'automations':
      return (await call()).automations
    case 'send':
      return call({
        type: 'message.send',
        thread: target,
        prompt: args.join(' '),
        request: crypto.randomUUID(),
      })
    case 'run':
      return call({ type: 'automation.run', id: target, request: crypto.randomUUID() })
    case 'command':
      return call(JSON.parse(values.json ?? ''))
    default:
      throw Error(usage)
  }
}
main()
  .then((data) => {
    if (data !== undefined) console.log(JSON.stringify(data, null, 2))
  })
  .catch((error) => {
    console.error(error instanceof Error ? error.message : 'Request failed')
    process.exitCode = 1
  })
