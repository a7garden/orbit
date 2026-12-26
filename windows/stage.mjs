import { cpSync, mkdirSync, copyFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
const root = fileURLToPath(new URL('../', import.meta.url))
const stage = join(root, 'windows/runtime')
if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('Windows x64 required')
mkdirSync(stage)
cpSync(join(root, 'web/locales'), join(stage, 'locales'), { recursive: true })
for (const name of [
  'server',
  'shared',
  'plugins',
  'dist',
  'workspace.ts',
  'LICENSE',
  'package.json',
  'package-lock.json',
])
  cpSync(join(root, name), join(stage, name), { recursive: true })
copyFileSync(process.execPath, join(stage, 'node.exe'))
