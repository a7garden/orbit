import { compileImages, openImageJob } from '@earendil-works/pi-images'
import { constants } from 'node:fs'
import { open, readFile, realpath, lstat } from 'node:fs/promises'
import { isAbsolute, join, dirname } from 'node:path'

const stems = [
  'favicon',
  'public/favicon',
  'app/favicon',
  'app/icon',
  'src/favicon',
  'src/app/icon',
  'assets/favicon',
  'assets/icon',
  'static/favicon',
  'logo',
  'public/logo',
  'public/icon',
  'src-tauri/icons/icon',
  'app-icon',
  'icon',
  'web/public/favicon',
]
const candidates = stems.flatMap((stem) => [stem + '.png', stem + '.webp'])
const sources = [
  'index.html',
  'public/index.html',
  'src/index.html',
  'app/root.tsx',
  'src/root.tsx',
  'app/routes/__root.tsx',
  'src/routes/__root.tsx',
]

// Treat repository contents as data. Never fetch a URL or follow a link outside the registered folder.
async function bounded(root: string, file: string, limit: number) {
  const path = join(root, file)
  let dir = root
  for (const part of file.split(/[\\/]/).slice(0, -1)) {
    dir = join(dir, part)
    if (!(await lstat(dir)).isDirectory()) return
  }
  const info = await lstat(path)
  if (!info.isFile() || info.size > limit || (await realpath(path)) !== path) return
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const actual = await handle.stat()
    if (!actual.isFile() || actual.ino !== info.ino || actual.dev !== info.dev || actual.size > limit) return
    const bytes = Buffer.alloc(actual.size)
    if ((await handle.read(bytes)).bytesRead === bytes.length) return bytes
  } finally {
    await handle.close()
  }
}
let decoder: Promise<WebAssembly.Module> | undefined
export async function iconPng(bytes: Buffer) {
  if (
    bytes.length > 512 * 1024 ||
    !(
      bytes.toString('hex', 0, 8) === '89504e470d0a1a0a' ||
      (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP')
    )
  )
    return
  decoder ??= readFile(new URL(import.meta.resolve('@earendil-works/pi-images/pi-images.wasm'))).then(
    (data) => compileImages(new Uint8Array(data)),
  )
  const job = await openImageJob(await decoder)
  try {
    if (!job.fit(bytes, 96, 96, 1)) return
    const png = job.png()
    if (png && png.length <= 49152) return 'data:image/png;base64,' + Buffer.from(png).toString('base64')
  } finally {
    job.close()
  }
}
function localIcons(source: string, html: string) {
  for (const [tag] of html.matchAll(/<link\b[^>]{1,1024}>/gi)) {
    if (!/\srel\s*=\s*["'](?:shortcut )?(?:apple-touch-)?icon["']/i.test(tag)) continue
    const href = /\shref\s*=\s*["'](\/?[\w./-]+\.(?:png|webp))(?:[?#][^"']*)?["']/i.exec(tag)?.[1]
    if (
      !href ||
      href.startsWith('//') ||
      href.split('/').some((part) => part.startsWith('.') && part !== '.')
    )
      continue
    const name = href.replace(/^\//, '')
    return [join('public', name), href.startsWith('/') ? name : join(dirname(source), name)]
  }
  return []
}
export async function projectIcon(folder: string) {
  if (!isAbsolute(folder)) return
  const root = await realpath(folder).catch(() => undefined)
  if (!root) return
  const probe = async (file: string) => {
    try {
      const bytes = await bounded(root, file, 512 * 1024)
      if (bytes) return await iconPng(bytes)
    } catch {
      /* A missing or malformed icon must not block adding the folder. */
    }
  }
  for (const file of candidates) {
    const icon = await probe(file)
    if (icon) return icon
  }
  for (const source of sources) {
    const html = await bounded(root, source, 256 * 1024).catch(() => undefined)
    if (!html) continue
    for (const file of localIcons(source, html.toString())) {
      const icon = await probe(file)
      if (icon) return icon
    }
  }
}
