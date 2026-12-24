import { cpSync, mkdirSync, copyFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
const root = fileURLToPath(new URL('../', import.meta.url))
const stage = join(root, 'windows/runtime')
if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('Windows x64 required')
mkdirSync(stage)
for (const name of [
  'server',
  'shared',
  'plugins',
  'dist',
  'workspace.ts',
  'package.json',
  'package-lock.json',
])
  cpSync(join(root, name), join(stage, name), { recursive: true })
copyFileSync(process.execPath, join(stage, 'node.exe'))
