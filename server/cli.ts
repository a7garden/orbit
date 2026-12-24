import { backupCommand } from './snapshot-cli.ts'
import { agentCatalog, providerProcess } from './coding-agents.ts'
import { parseArgs } from 'node:util'
import { resolve } from 'node:path'
import { chatConsole } from './console.ts'
import { doctor } from './tools.ts'
import { agentInput } from '../shared/browser.ts'
import { command } from '../shared/model.ts'

const usage =
  'orbit [--port PORT] backup create|verify|restore DIRECTORY [--data ROOT] [--approve DIGEST] | doctor|state|updates|update|bots|rooms|room NAME BOT_ID BOT_ID ...|offers|accept ID|dismiss ID|projects|project status|prune ID|project folder ID PATH|plugins|plugin draft PROJECT THREAD PROMPT [--app ID]|plugin drafts PROJECT [REQUEST]|plugin init ID FILE|plugin schema|plugin check FILE|plugin preview FILE [--json SAMPLE]|plugin list PROJECT|plugin show PROJECT ID VERSION|plugin install PROJECT FILE [--current VERSION] --approve DIGEST|plugin access PROJECT ID --current VERSION --json POLICY|plugin disable PROJECT ID --current VERSION|plugin restore PROJECT ID VERSION --current VERSION --approve DIGEST|things PROJECT [QUERY] [OFFSET]|thing get ID|thing actions ID|thing create PROJECT APP ACTION NAME|thing apply ID REVISION OPERATION --json INPUT|apps PROJECT|app install PROJECT --json JSON|app remove PROJECT APP|app view PROJECT APP ACTION|app inspect PROJECT APP ACTION|app run PROJECT APP ACTION THREAD [INPUT]|events PROJECT [AFTER]|audit PROJECT [BEFORE]|rules PROJECT|rule add PROJECT --json RULE|rule pause|resume|remove PROJECT ID REVISION|agent list PROJECT|agent get|review PROJECT ID|agent delegate PROJECT AGENT --json JOB|agent work PROJECT ID --approve REVISION|agent cancel|detach PROJECT ID REVISION|agent forward PROJECT ID REVISION THREAD|agents|code PROJECT [durable [THREAD]|pi|claude|codex]|inbox|automations|browser ID inspect|open URL|wait ROLE NAME|click ROLE NAME|scroll up|down|chat ID|send ID MESSAGE|run ID|command --json JSON'
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    app: { type: 'string' },
    approve: { type: 'string' },
    data: { type: 'string' },
    current: { type: 'string' },
    port: { type: 'string' },
    json: { type: 'string' },
    help: { type: 'boolean', short: 'h' },
  },
})
if (values.help || positionals[0] === 'help') {
  console.log(usage)
  process.exit(0)
}
const port = Number(values.port ?? process.env.ORBIT_PORT ?? 47821)
if (!Number.isSafeInteger(port) || port < 1024 || port > 65535) throw Error('Invalid port')
const [action, target, ...args] = positionals

async function call(body?: unknown, path?: string) {
  const statePath = action === 'chat' ? 'state?thread=' + encodeURIComponent(target) : 'state'
  const response = await fetch(
    'http://127.0.0.1:' + port + '/api/' + (body ? 'commands' : (path ?? statePath)),
    {
      method: body ? 'POST' : 'GET',
      headers: { 'X-Orbit-Client': '1', 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(command.parse(body)) : undefined,
      redirect: 'error',
    },
  )
  const data = await response.json()
  if (!response.ok) throw Error(data.error)
  return data
}

async function main() {
  if (values.data && action !== 'backup') throw Error('--data는 backup 명령에서만 사용하세요.')
  switch (action) {
    case 'backup':
      if (args.length !== 1) throw Error('orbit backup create|verify|restore DIRECTORY')
      return backupCommand(target, args[0], values)
    case 'doctor':
      return doctor()
    case 'browser': {
      if (!/^[0-9a-f-]{36}$/.test(target)) throw Error('대화 ID가 필요합니다.')
      const [action, option, ...rest] = args
      const data = agentInput.parse(
        action === 'open'
          ? { action, url: option }
          : action === 'click' || action === 'wait'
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
    case 'plugin':
      return (await import('./plugin-cli.ts')).pluginCommand(target, args, values, call)
    case 'plugins':
      return call(undefined, 'plugins')
    case 'things':
      if (!target) throw Error(usage)
      return call(
        undefined,
        'things?' + new URLSearchParams({ project: target, q: args[0] ?? '', offset: args[1] ?? '0' }),
      )
    case 'thing': {
      if (target === 'create') {
        const [project, app, action, ...name] = args
        return call({ type: 'page.create', project, app, action, name: name.join(' ') })
      }
      const [id, revision, operation] = args
      if (!id) throw Error(usage)
      if (target === 'apply')
        return call({ type: 'page.apply', id, revision, operation, input: JSON.parse(values.json ?? '') })
      if ((target === 'actions' || target === 'get') && /^[a-f0-9-]{36}$/i.test(id))
        return call(undefined, 'pages/' + id + (target === 'actions' ? '/actions' : ''))
      throw Error(usage)
    }
    case 'apps':
      if (!target) throw Error(usage)
      return call(undefined, 'apps?' + new URLSearchParams({ project: target }))
    case 'app': {
      const [project, app, key, thread, ...rest] = args
      if (!project) throw Error(usage)
      switch (target) {
        case 'install':
          return call({ type: 'app.install', project, manifest: JSON.parse(values.json ?? '') })
        case 'remove':
          return call({ type: 'app.remove', project, app })
        case 'inspect':
          if (!app || !key) throw Error(usage)
          return call(undefined, 'apps/inspect?' + new URLSearchParams({ project, app, action: key }))
        case 'view':
          if (!app || !key) throw Error(usage)
          return call(undefined, 'apps?' + new URLSearchParams({ project, app, action: key }))
        case 'run':
          return call({
            type: 'app.run',
            project,
            app,
            action: key,
            thread,
            input: rest.join(' '),
            request: crypto.randomUUID(),
          })
        default:
          throw Error(usage)
      }
    }
    case 'events':
    case 'audit':
      return call(
        undefined,
        'audit?' +
          new URLSearchParams({
            project: target,
            ...(args[0]
              ? { [action === 'audit' ? 'before' : 'after']: args[0] }
              : action === 'events'
                ? { after: '0' }
                : {}),
          }),
      )
    case 'rules':
      return call(undefined, 'rules?' + new URLSearchParams({ project: target }))
    case 'rule': {
      const [project, id, revision] = args
      if (target === 'add')
        return call({
          type: 'rule.add',
          request: crypto.randomUUID(),
          project,
          rule: JSON.parse(values.json ?? ''),
        })
      if (target === 'remove') return call({ type: 'rule.remove', project, id, revision })
      if (target === 'pause' || target === 'resume')
        return call({ type: 'rule.toggle', enabled: target === 'resume', project, id, revision })
      throw Error(usage)
    }
    case 'agent':
      return (await import('./adapter-cli.ts')).agentCLI(call, port, target, args, values)
    case 'agents':
      return agentCatalog()
    case 'code': {
      const [agent = 'durable', existing] = args
      const state = await call()
      const project = state.projects.find((p: { id: string }) => p.id === target)
      if (!project || args.length > 2) throw Error(usage)
      if (agent !== 'durable') {
        if (existing || state.mode === 'preview') throw Error(usage)
        providerProcess(agent, project.folder)
        const id = crypto.randomUUID()
        await call({
          type: 'agent.delegate',
          request: id,
          agent,
          project: target,
          prompt: '대화형 터미널',
          interactive: true,
        })
        return (await import('./adapter-cli.ts')).runAdapter(call, port, target, id, undefined, true)
      }
      if (state.mode === 'offline') throw Error('Pi를 연결한 뒤 실행하세요.')
      if (
        existing &&
        !state.threads.some(
          (t: { id: string; project: string; kind: string }) =>
            t.id === existing && t.project === target && t.kind === 'project',
        )
      )
        throw Error('같은 프로젝트의 대화를 선택하세요.')
      const thread = existing ?? (await call({ type: 'project.session', project: target, name: '코딩' })).id
      return chatConsole('http://127.0.0.1:' + port, thread, (body) =>
        call(body, 'state?thread=' + encodeURIComponent(thread)),
      )
    }
    case 'projects':
      return (await call()).projects
    case 'project': {
      const [id, path] = args
      if (!id) throw Error(usage)
      if (target === 'status') return call(undefined, 'project-git?' + new URLSearchParams({ id }))
      if (target === 'prune') return call({ type: 'project.prune', id })
      if (target === 'folder') {
        if (!path) throw Error(usage)
        return call({ type: 'project.relocate', id, folder: resolve(path) })
      }
      throw Error(usage)
    }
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
