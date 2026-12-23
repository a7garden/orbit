import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { z } from 'zod'
import { pluginPackage } from '../plugins/records/contract.ts'
import { preview, digest } from './plugin-sdk.ts'

function load(path: string) {
  const stat = statSync(path)
  if (!stat.isFile() || stat.size > 65536) throw Error('64 KiB 이하의 JSON 파일이 필요합니다.')
  const parsed = pluginPackage.safeParse(JSON.parse(readFileSync(path, 'utf8')))
  if (!parsed.success)
    throw Error(parsed.error.issues.map((i) => i.path.join('.') + ': ' + i.message).join('\n'))
  return parsed.data
}

export function pluginCommand(
  sub: string,
  args: string[],
  flags: { app?: string; approve?: string; current?: string; json?: string },
  call: (body?: unknown, path?: string) => Promise<unknown>,
) {
  const [project, id, version] = args
  if (sub === 'draft')
    return call({
      type: 'studio.generate',
      project,
      thread: id,
      prompt: args.slice(2).join(' '),
      request: crypto.randomUUID(),
      app: flags.app,
    })
  if (sub === 'drafts')
    return call(
      undefined,
      'plugins/drafts?' + new URLSearchParams({ project, ...(id ? { request: id } : {}) }),
    )
  if (sub === 'schema') return z.toJSONSchema(pluginPackage)
  if (!project) throw Error('프로젝트 이름 또는 파일 경로를 입력하세요.')
  if (sub === 'init') {
    if (!id) throw Error('orbit plugin init ID FILE')
    const pkg = pluginPackage.parse({
      sdk: 1,
      id: project,
      name: project,
      version: 1,
      agentEdit: false,
      fields: [{ key: 'title', label: '이름', type: 'text' }],
    })
    writeFileSync(id, JSON.stringify(pkg, null, 2) + '\n', { flag: 'wx' })
    return { file: id, manifest: pkg }
  }
  if (sub === 'check' || sub === 'preview') {
    const pkg = load(project)
    return sub === 'check'
      ? { valid: true, id: pkg.id, version: pkg.version, digest: digest(pkg) }
      : preview(pkg, flags.json === undefined ? undefined : JSON.parse(flags.json))
  }
  if (sub === 'list') return call(undefined, 'plugins/installed?' + new URLSearchParams({ project }))
  if (!id) throw Error('플러그인 파일 또는 ID를 입력하세요.')
  if (sub === 'show')
    return call(undefined, 'plugins/release?' + new URLSearchParams({ project, id, version }))
  const current = Number(flags.current ?? 0),
    approve = flags.approve
  if (sub === 'access')
    return call({ ...JSON.parse(flags.json ?? '{}'), type: 'plugin.access', project, id, current })
  if (sub === 'disable') return call({ type: 'plugin.disable', project, id, current })
  if (!approve) throw Error('검토한 패키지의 --approve DIGEST가 필요합니다.')
  if (sub === 'install')
    return call({ type: 'plugin.install', project, manifest: load(id), approve, current })
  if (sub === 'restore')
    return call({ type: 'plugin.restore', project, id, version: Number(version), approve, current })
  throw Error('지원하지 않는 플러그인 명령입니다.')
}
