import {
  closeSync,
  constants,
  fchmodSync,
  fstatSync,
  fsyncSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { join, isAbsolute, dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createPatch } from 'diff'
import { git } from './git.ts'
import { InputError } from '../workspace.ts'

const conflict = () =>
  new InputError('실행 후 파일이나 저장소가 변경되었습니다. 현재 내용을 먼저 확인하세요.')
const allowed = (name: string) =>
  !isAbsolute(name) &&
  !/[\\\x00-\x1f]/.test(name) &&
  !name
    .split('/')
    .some(
      (part) =>
        !part || part.startsWith('.') || /credential|secret|token|password|private|\.pem$|\.key$/i.test(part),
    )
type File = { text: string; mode: number; index: string }
function read(root: string, name: string, index: string): File {
  const file = join(root, name)
  if (!allowed(name) || realpathSync(file) !== file) throw conflict()
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const stat = fstatSync(fd)
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 128 * 1024) throw conflict()
    const bytes = readFileSync(fd)
    if (bytes.includes(0) || !Buffer.from(bytes.toString()).equals(bytes)) throw conflict()
    return { text: bytes.toString(), mode: stat.mode & 0o777, index }
  } finally {
    closeSync(fd)
  }
}
async function tracked(root: string) {
  const result = new Map<string, string>()
  for (const entry of (await git(root, ['ls-files', '--stage', '-z', '--', '.'])).split('\0')) {
    const [index, name] = entry.split('\t')
    if (name && /^100(644|755) [0-9a-f]+ 0$/.test(index) && allowed(name)) result.set(name, index)
  }
  return result
}
type Review = {
  root: string
  files: Map<string, File>
  changes?: Map<string, { before: File; after: File }>
  partial: boolean
}
export class TurnReviews {
  #entries = new Map<string, Review>()
  async begin(id: string, root: string) {
    if (realpathSync(root) !== root) return
    const index = await tracked(root)
    const files = new Map<string, File>()
    let size = 0
    let examined = 0
    for (const [name, hash] of index) {
      if (++examined > 400 || size >= 2 * 1024 * 1024) break
      try {
        const file = read(root, name, hash)
        size += Buffer.byteLength(file.text)
        if (size <= 2 * 1024 * 1024) files.set(name, file)
      } catch {
        continue
      }
    }
    while (this.#entries.size >= 8) this.#entries.delete(this.#entries.keys().next().value!)
    this.#entries.set(id, { root, files, partial: files.size !== index.size })
  }
  async finish(id: string) {
    const entry = this.#entries.get(id)
    if (!entry || entry.changes) return
    const changes = new Map<string, { before: File; after: File }>()
    const index = await tracked(entry.root)
    let size = 0
    for (const [name, before] of entry.files) {
      if (size >= 2 * 1024 * 1024) {
        entry.partial = true
        break
      }
      try {
        const after = read(entry.root, name, index.get(name) ?? '')
        if (!after.index || after.index !== before.index || after.mode !== before.mode) {
          entry.partial = true
          continue
        }
        if (before.text !== after.text) {
          changes.set(name, { before, after })
          size += after.text.length
        }
      } catch {
        entry.partial = true
      }
    }
    entry.files.clear()
    entry.changes = changes
  }
  list() {
    return [...this.#entries].flatMap(([id, item]) => (item.changes?.size ? [id] : []))
  }
  show(id: string, root: string, name?: string) {
    const entry = this.#entries.get(id)
    if (!entry?.changes || entry.root !== root) throw conflict()
    if (name === undefined) return { files: [...entry.changes.keys()], partial: entry.partial }
    const change = entry.changes.get(name)
    if (!change) throw conflict()
    const patch = createPatch(name, change.before.text, change.after.text, '실행 전', '실행 후', {
      timeout: 100,
    })
    if (!patch) throw new InputError('변경 내용이 너무 복잡합니다.')
    return { patch }
  }
  async undo(id: string, root: string, name: string, valid: () => boolean) {
    const entry = this.#entries.get(id)
    const change = entry?.changes?.get(name)
    if (!change || !entry || entry.root !== root) throw conflict()
    const index = await tracked(root)
    const check = () => {
      if (!valid() || index.get(name) !== change.after.index || entry.changes?.get(name) !== change)
        throw conflict()
      const current = read(root, name, change.after.index)
      if (current.mode !== change.after.mode || current.text !== change.after.text) throw conflict()
    }
    check()
    const path = join(root, name),
      temp = join(dirname(path), '.orbit-undo-' + randomUUID())
    const fd = openSync(temp, 'wx', change.before.mode)
    try {
      writeFileSync(fd, change.before.text)
      fchmodSync(fd, change.before.mode)
      fsyncSync(fd)
      check()
      renameSync(temp, path)
      entry.changes!.delete(name)
    } finally {
      closeSync(fd)
      try {
        unlinkSync(temp)
      } catch {
        /* renamed */
      }
    }
  }
}
