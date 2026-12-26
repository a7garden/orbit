import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, readFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { activate, compilePlugins, type Plugin } from '../shared/plugin-host.ts'

const base = { id: 'base', contributes: [] } as const
const child = { id: 'child', requires: ['base'], contributes: [{ slot: 'kind', id: 'sample' }] } as const
const graph = [child, base]
test('plugin graph rejects missing, cyclic and incompatible dependencies before activation', () => {
  assert.throws(() => compilePlugins([child]), /Missing dependency/)
  assert.throws(() => compilePlugins([child, { ...base, requires: ['child'] }]), /cycle/)
  assert.throws(() => compilePlugins([{ ...base, version: 2 } as unknown as Plugin]), /version/)
  let started = false
  assert.throws(
    () =>
      activate<{ kind: string }>(
        graph,
        {
          base: {
            activate() {
              started = true
            },
            kind: { sample: 'wrong' },
          },
        },
        ['kind'],
      ),
    /Invalid binding/,
  )
  assert.throws(
    () =>
      activate<{ kind: string }>(
        graph,
        {
          base: {
            activate() {
              started = true
            },
          },
        },
        ['kind'],
      ),
    /Missing binding/,
  )
  assert.equal(started, false)
})
test('activation is dependency ordered, rolls back on failure and disposes once in reverse', () => {
  const log: string[] = []
  const start = (id: string) => () => {
    log.push(id)
    return () => {
      log.push('-' + id)
    }
  }
  const facets = {
    base: { activate: start('base') },
    child: { activate: start('child'), kind: { sample: 'ok' } },
  }
  const host = activate<{ kind: string }>(graph, facets, ['kind'])
  assert.equal(host.get('kind', 'sample'), 'ok')
  host.close()
  host.close()
  assert.deepEqual(log, ['base', 'child', '-child', '-base'])
  assert.throws(() => host.find('kind', 'sample'), /closed/)
  log.length = 0
  assert.throws(
    () =>
      activate<{ kind: string }>(
        graph,
        {
          ...facets,
          child: {
            kind: { sample: 'ok' },
            activate() {
              throw Error('startup')
            },
          },
        },
        ['kind'],
      ),
    /startup/,
  )
  assert.deepEqual(log, ['base', '-base'])
})

// Build a separate source fixture, never load plugins from a runtime project or change the real catalog.
test('new kind without web or agent code: generated contract, revisioned SQLite state and common agent read', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'orbit-kind-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  for (const file of ['shared', 'plugins', 'server', 'scripts/plugins.mjs', 'package.json'])
    cpSync(file, join(cwd, file), { recursive: true })
  symlinkSync(resolve('node_modules'), join(cwd, 'node_modules'), 'dir')
  const dir = join(cwd, 'plugins/fixture')
  mkdirSync(dir)
  writeFileSync(
    join(dir, 'plugin.json'),
    JSON.stringify({
      id: 'fixture',
      version: 1,
      order: 500,
      requires: ['work-pages'],
      contributes: [{ slot: 'kind', id: 'sample' }],
    }),
  )
  writeFileSync(
    join(dir, 'contract.ts'),
    `import {z} from 'zod'; import {actionFields} from '../../shared/thing.ts';export const kinds=[z.strictObject({...actionFields,kind:z.literal('sample')})] as const`,
  )
  writeFileSync(
    join(dir, 'server.ts'),
    `import {z} from 'zod';import {operation} from '../../server/operation.ts';export default {kind:{sample:{live:false,initial:()=>[{n:1}],read:({items})=>items,operations:{set:operation(z.int(),(_,n)=>[{n}]),increment:operation(z.int(),(items,n)=>[{n:items[0].n+n}],{access:'edit',description:'Increment value'})}}}}`,
  )
  // Generation must not update the catalog if either visual facet is missing.
  const catalog = join(cwd, 'plugins/generated/catalog.ts')
  const before = readFileSync(catalog, 'utf8')
  const gallery = join(cwd, 'plugins/gallery/presentation.tsx')
  const view = readFileSync(gallery, 'utf8')
  rmSync(gallery)
  assert.throws(
    () => execFileSync(process.execPath, ['scripts/plugins.mjs'], { cwd, stdio: 'pipe' }),
    /gallery needs presentation.tsx/,
  )
  assert.equal(readFileSync(catalog, 'utf8'), before)
  writeFileSync(gallery, view)
  execFileSync(process.execPath, ['scripts/plugins.mjs'], { cwd })
  const list = execFileSync(process.execPath, ['scripts/plugins.mjs', '--check', '--list'], {
    cwd,
    encoding: 'utf8',
  })
  assert.match(list, /gallery ← threads\s+visual:gallery/)
  assert.match(list, /kind:sample/)
  execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
 import assert from 'node:assert/strict'
 import {DatabaseSync} from 'node:sqlite'
 import {ProjectApps} from './server/project-apps.ts'
 import {command,projectApp} from './shared/model.ts'
 let db=new DatabaseSync('state.db')
 db.exec('CREATE TABLE page_tool_receipts(run,task,fingerprint,result); CREATE TABLE project_apps(project,id,manifest); CREATE TABLE project_pages(id,project,app,action,name,revision,items)')
 let apps=new ProjectApps(db)
 apps.install('A',projectApp.parse({version:1,id:'custom',name:'App',actions:[{kind:'sample',id:'test',name:'Test'}]}))
 const id=apps.change({type:'page.create',project:'A',app:'custom',action:'test',name:'Object'})
 const {revision,items}=apps.page(id)
 assert.deepEqual(items,[{n:1}])
 const change=command.parse({type:'page.apply',id,revision,operation:'set',input:2})
 assert.throws(()=>apps.change({...change,input:'2'}),/입력/)
 assert.throws(()=>apps.change({...change,operation:'constructor'}),/지원/)
 apps.change(change)
 assert.throws(()=>apps.change(change),/변경/)
 db.close();db=new DatabaseSync('state.db');apps=new ProjectApps(db)
 const call={type:'page-tool',tool:'orbit_pages',task:1,args:{id}}
 assert.throws(()=>apps.tool('B','run',call),/프로젝트/)
 const result=JSON.parse(apps.tool('A','run',call))
 const actions=JSON.parse(apps.tool('A','run',{...call,args:{id,actions:true}}))
 assert.deepEqual(actions.actions.map(a=>a.operation),['increment'])
 assert.throws(()=>apps.tool('A','run',{...call,tool:'orbit_update',args:{op:'apply',id,revision:result.revision,operation:'set',input:4}}),/허용/)
 assert.equal(result.kind,'sample');assert.deepEqual(result.items,[{n:2}]);assert.deepEqual(result.items,apps.page(id).items)
 assert.notEqual(result.revision,revision)
 const update={...call,tool:'orbit_update',args:{op:'apply',id,revision:result.revision,operation:'increment',input:3}}
 const receipt=apps.tool('A','run',update)
 assert.equal(apps.tool('A','run',update),receipt)
 assert.deepEqual(apps.page(id).items,[{n:5}])
 assert.throws(()=>apps.tool('A','run',{...call,tool:'orbit_update',args:{op:'set',id,input:3}}),/필드/)
 db.close()`,
    ],
    { cwd },
  )
})
