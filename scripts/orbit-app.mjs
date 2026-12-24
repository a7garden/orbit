// Maintainer CLI. Compile sources as data; never import a package's code or run install hooks.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { appBundle } from '../plugins/studio/contract.ts'
import { checkApp } from '../server/app-check.ts'

const [, , command, folder] = process.argv
if (!folder || !['init', 'build', 'test'].includes(command))
  throw Error('npm run app -- init|build|test DIRECTORY')
const root = resolve(folder)
const file = (name) => join(root, name)
const read = (name) => readFileSync(file(name), 'utf8')
if (command === 'init') {
  mkdirSync(root)
  const create = (name, data) => writeFileSync(file(name), data, { flag: 'wx' })
  create(
    'app.json',
    JSON.stringify(
      {
        name: '집계',
        icon: 'chart',
        scenarios: [
          {
            name: '누적 기록',
            steps: [
              { op: 'click', selector: 'button' },
              { op: 'expect', selector: 'output', text: '1' },
              { op: 'reload' },
              { op: 'click', selector: 'button' },
              { op: 'expect', selector: 'output', text: '2' },
            ],
          },
        ],
        methods: [{ id: 'count', description: '누적 횟수', agent: true, background: true }],
      },
      null,
      2,
    ),
  )
  create(
    'index.html',
    '<!doctype html><meta charset="utf-8"><style>body{background:Canvas;color:CanvasText;color-scheme:light dark;font:16px system-ui}</style><button>기록</button> <output>0</output>',
  )
  create(
    'web.ts',
    `declare const orbit: {
  preview: boolean
  request(method: string, input: unknown): Promise<unknown>
  ask(prompt: string): Promise<string>
  state: Record<string,unknown>
  settings: Record<string,unknown>
  save(state: Record<string,unknown>): Promise<void>
}
const total = document.querySelector('output')!
document.querySelector('button')!.onclick = async () => {
  total.value = String(orbit.preview ? Number(total.value)+1 : await orbit.request('count', {}))
}
`,
  )
  create(
    'server.ts',
    `declare const store: Record<string,unknown>
declare const settings: Record<string,unknown>
declare const state: Record<string,unknown>
declare const items: Record<string,unknown>[]
declare const input: unknown
function count() {
  store.total = Number(store.total ?? 0) + 1
  return store.total
}
`,
  )
  console.log('Created', root)
} else {
  const compile = (name, web) => {
    const tmp = mkdtempSync(join(tmpdir(), 'orbit-build-'))
    try {
      const config = join(tmp, 'tsconfig.json')
      const compilerOptions = {
        target: 'es2022',
        module: 'esnext',
        moduleDetection: 'legacy',
        lib: web ? ['es2022', 'dom'] : ['es2022'],
        types: [],
        strict: true,
        noResolve: true,
        skipLibCheck: true,
        rootDir: root,
        outDir: tmp,
      }
      writeFileSync(config, JSON.stringify({ compilerOptions, files: [file(name)] }))
      execFileSync(
        fileURLToPath(new URL('../node_modules/.bin/tsc', import.meta.url)),
        ['--project', config],
        { stdio: 'inherit' },
      )
      const js = readFileSync(join(tmp, name.replace(/\.ts$/, '.js')), 'utf8')
      execFileSync(process.execPath, ['--input-type=commonjs', '--check'], { input: js })
      return { js }
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  }
  const manifest = JSON.parse(read('app.json'))
  const web = compile('web.ts', true)
  const server = compile('server.ts', false)
  const methods = manifest.methods?.map((method) => {
    if (
      !/^[a-z][a-z0-9_]*$/.test(method.id) ||
      !new RegExp('^function ' + method.id + '\\(\\)', 'm').test(server.js)
    )
      throw Error('Expected synchronous function ' + method.id + '() in server.ts')
    return { ...method, body: server.js + '\nreturn ' + method.id + '()' }
  })
  const html =
    read('index.html') +
    '\n<script>(()=>{\n' +
    web.js.replace(/<\/script/gi, '<\\/script') +
    '\n})();</script>'
  const bundle = appBundle.parse({ ...manifest, sdk: 'orbit-app/1', html, methods })
  const output = JSON.stringify(bundle, null, 2)
  if (Buffer.byteLength(output) > 240 * 1024) throw Error('Bundle too large')
  if (command === 'test') {
    const report = await checkApp(bundle)
    console.log({ ...report, screens: report.screens.map(({ image, ...screen }) => screen) })
    if (report.status !== 'passed') process.exitCode = 1
  }
  if (!process.exitCode) {
    writeFileSync(file('orbit.json'), output + '\n')
    console.log(file('orbit.json'))
  }
}
