import { constants } from 'node:fs'
import { open, realpath, lstat } from 'node:fs/promises'
import { join, isAbsolute } from 'node:path'

// Treat repository contents as data. Never fetch a URL or follow a link outside the registered folder.
export async function bounded(root: string, file: string, limit: number) {
  if (
    isAbsolute(file) ||
    file.split(/[\\/]/).some((p) => p === '..' || !p || p === '.') ||
    file.includes(':')
  )
    return
  const path = join(root, file)
  let dir = root
  for (const part of file.split(/[\\/]/).slice(0, -1)) {
    dir = join(dir, part)
    if (!(await lstat(dir)).isDirectory()) return
  }
  const info = await lstat(path)
  if (!info.isFile() || info.nlink !== 1 || info.size > limit || (await realpath(path)) !== path) return
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const actual = await handle.stat()
    if (
      !actual.isFile() ||
      actual.nlink !== 1 ||
      (await realpath(path)) !== path ||
      actual.ino !== info.ino ||
      actual.dev !== info.dev ||
      actual.size > limit
    )
      return
    const bytes = Buffer.alloc(actual.size)
    if ((await handle.read(bytes)).bytesRead === bytes.length) return bytes
  } finally {
    await handle.close()
  }
}
