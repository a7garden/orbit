import { DatabaseSync, backup } from 'node:sqlite'
import {
  realpath,
  lstat,
  readdir,
  mkdir,
  mkdtemp,
  copyFile,
  rename,
  rm,
  writeFile,
  readFile,
  statfs,
  chmod,
} from 'node:fs/promises'
import { dirname, basename, join, resolve, relative, sep, isAbsolute } from 'node:path'
import { InputError } from './input-error.ts'
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import type { Engine } from './engine.ts'

const name = /^snapshot-\d{13}-[0-9a-f-]{36}$/
async function metadata(path: string) {
  try {
    return await lstat(path)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return
    throw err
  }
}
async function size(path: string): Promise<number> {
  const info = await metadata(path)
  if (!info || info.isSymbolicLink()) return 0
  if (!info.isDirectory()) return info.size
  let sum = 0
  for (const child of await readdir(path)) sum += await size(join(path, child))
  return sum
}
async function ensureDir(path: string) {
  await mkdir(path, { mode: 0o700 }).catch((err) => {
    if (err.code !== 'EEXIST') throw err
  })
  if (!(await lstat(path)).isDirectory()) throw new InputError('실제 폴더를 사용하세요.')
}
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
const allowed = /^(?:conversation\.sqlite|\.submitted|[0-9TZ_.:-]+_[0-9a-f-]{36}\.jsonl)$/i
const invalid = () => new InputError('백업 파일, 무결성 또는 세션 연결을 확인하세요.')
async function regular(path: string) {
  const info = await lstat(path)
  if (!info.isFile() || info.nlink !== 1) throw new InputError('링크와 특수 파일은 백업할 수 없습니다.')
  return info
}
async function snapshotFile(from: string, to: string) {
  await regular(from)
  for (const ext of ['-wal', '-shm', '-journal']) if (await metadata(from + ext)) await regular(from + ext)
  const db = new DatabaseSync(from, { readOnly: true })
  try {
    await backup(db, to)
  } finally {
    db.close()
  }
  await chmod(to, 0o600)
  const copy = new DatabaseSync(to)
  try {
    copy.exec('PRAGMA journal_mode=DELETE')
  } finally {
    copy.close()
  }
}
async function names(path: string) {
  if (!(await lstat(path)).isDirectory()) throw new InputError('세션 경로에 링크를 사용할 수 없습니다.')
  return (await readdir(path)).sort()
}
async function inventory(root: string, live = false) {
  const folder = join(root, 'sessions')
  const paths = ['orbit.sqlite'],
    sessions: string[] = []
  if (live && !(await metadata(folder))) return { paths, sessions }
  for (const id of await names(folder)) {
    if (live && id === '.DS_Store') continue
    const dir = join(folder, id)
    const files = await names(dir)
    if (!uuid.test(id)) throw invalid()
    sessions.push(id)
    for (const file of files) {
      if (live && (file === '.DS_Store' || /^conversation\.sqlite-(?:wal|shm|journal)$/.test(file))) continue
      if (!allowed.test(file)) throw invalid()
      paths.push('sessions/' + id + '/' + file)
    }
  }
  return { paths, sessions }
}
async function copySet(source: string, to: string, live: boolean) {
  const { paths, sessions } = await inventory(source, live)
  await mkdir(join(to, 'sessions'), { mode: 0o700 })
  for (const id of sessions) await mkdir(join(to, 'sessions', id), { mode: 0o700 })
  for (const path of paths) {
    const file = join(source, path),
      target = join(to, path)
    if (live && path.endsWith('.sqlite')) await snapshotFile(file, target)
    else {
      await regular(file)
      await copyFile(file, target)
      await chmod(target, 0o600)
    }
  }
}
// The manifest contains only sorted relative paths reconstructed from a closed allow-list.
async function describe(root: string, created: number) {
  const { paths, sessions } = await inventory(root)
  const files = []
  for (const path of paths) {
    const file = join(root, path)
    const bytes = (await regular(file)).size
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(file)) hash.update(chunk)
    files.push({ path, bytes, sha256: hash.digest('hex') })
  }
  return { format: 'orbit-workspace', version: 1, created, sessions, files }
}
function hasTable(db: DatabaseSync, table: string) {
  return !!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table)
}
async function validate(root: string, manifest: Awaited<ReturnType<typeof describe>>) {
  for (const { path } of manifest.files) {
    if (!path.endsWith('.sqlite')) continue
    const db = new DatabaseSync(join(root, path), { readOnly: true })
    try {
      db.exec('PRAGMA trusted_schema=OFF')
      if (
        db.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok' ||
        db.prepare('PRAGMA foreign_key_check').get()
      )
        throw invalid()
      if (path !== 'orbit.sqlite') continue
      if (db.prepare("SELECT 1 FROM runs WHERE phase IN ('queued','starting','running') LIMIT 1").get())
        throw new InputError('대기 중이거나 실행 중인 작업을 마친 뒤 백업하세요.')
      if (
        hasTable(db, 'agent_jobs') &&
        db.prepare("SELECT 1 FROM agent_jobs WHERE phase IN ('running','stopping') LIMIT 1").get()
      )
        throw new InputError('실행 중인 외부 작업을 먼저 마치세요.')
      const fresh = hasTable(db, 'automation_sessions')
        ? ' UNION SELECT session FROM automation_sessions'
        : ''
      const isolated = hasTable(db, 'isolated_runs') ? ' UNION SELECT session FROM isolated_runs' : ''
      for (const row of db
        .prepare('SELECT session FROM threads UNION SELECT session FROM room_members' + isolated + fresh)
        .all()) {
        if (!row.session) continue
        const m = String(row.session).match(/^pi:(durable:)?([0-9a-f-]{36})$/)
        if (!m || !manifest.sessions.includes(m[2])) throw invalid()
        const prefix = 'sessions/' + m[2] + '/'
        const files = manifest.files.filter((f) => f.path.startsWith(prefix))
        if (
          files.some((f) => f.path === prefix + '.submitted') &&
          !files.some((f) =>
            m[1] ? f.path === prefix + 'conversation.sqlite' : f.path.endsWith('_' + m[2] + '.jsonl'),
          )
        )
          throw invalid()
      }
    } finally {
      db.close()
    }
  }
}
export async function writeSnapshot(root: string, target: string, created = Date.now()) {
  if (await metadata(target)) throw new InputError('새 폴더를 지정하세요.')
  const temp = await mkdtemp(join(dirname(target), '.partial-'))
  try {
    await copySet(root, temp, true)
    const manifest = await describe(temp, created)
    await validate(temp, manifest)
    const raw = JSON.stringify(manifest)
    if (Buffer.byteLength(raw) > 16 * 1024 * 1024) throw invalid()
    await writeFile(join(temp, 'manifest.json'), raw, { mode: 0o600 })
    if (await metadata(target)) throw new InputError('새 폴더를 지정하세요.')
    await rename(temp, target)
    return summary(manifest, raw)
  } catch (err) {
    await rm(temp, { recursive: true, force: true })
    throw err
  }
}
function summary(manifest: Awaited<ReturnType<typeof describe>>, raw: string) {
  return {
    format: manifest.format,
    created: manifest.created,
    files: manifest.files.length,
    sessions: manifest.sessions.length,
    bytes: manifest.files.reduce((sum, f) => sum + f.bytes, 0),
    digest: createHash('sha256').update(raw).digest('hex'),
  }
}
async function header(from: string) {
  if ((await names(from)).join('|') !== 'manifest.json|orbit.sqlite|sessions') throw invalid()
  const file = join(from, 'manifest.json')
  if ((await regular(file)).size > 16 * 1024 * 1024) throw invalid()
  const raw = await readFile(file, 'utf8')
  const created = JSON.parse(raw).created
  if (!Number.isSafeInteger(created) || created <= 0) throw invalid()
  return { created, raw }
}
export async function verifySnapshot(from: string) {
  const { created, raw } = await header(from)
  const manifest = await describe(from, created)
  if (JSON.stringify(manifest) !== raw) throw invalid()
  await validate(from, manifest)
  return summary(manifest, raw)
}
export async function newFolder(source: string, destination: string) {
  const parent = await realpath(dirname(resolve(destination)))
  const target = join(parent, basename(resolve(destination)))
  const root = await realpath(source)
  const rel = relative(root, target)
  if ((!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep)) || (await metadata(target)))
    throw new InputError('원본 밖의 새 폴더를 지정하세요.')
  return target
}
export async function makeSnapshot(root: string) {
  const base = join(root, 'backups')
  await ensureDir(base)
  const created = Date.now(),
    id = 'snapshot-' + created + '-' + randomUUID()
  await writeSnapshot(root, join(base, id), created)
  return id
}
// Copy into a fresh protected folder and verify the copied bytes before opening any database.
export async function restoreSnapshot(source: string, destination: string, approve?: string) {
  const from = resolve(source),
    to = await newFolder(from, destination)
  const { created, raw: expected } = await header(from)
  if (approve !== undefined && approve !== createHash('sha256').update(expected).digest('hex'))
    throw new InputError('검토한 digest와 다릅니다.')
  await mkdir(to, { mode: 0o700 })
  const lock = new DatabaseSync(join(to, 'host.lock'))
  try {
    lock.exec('BEGIN EXCLUSIVE')
    await copySet(from, to, false)
    const manifest = await describe(to, created)
    if (JSON.stringify(manifest) !== expected) throw invalid()
    await validate(to, manifest)
    const db = new DatabaseSync(join(to, 'orbit.sqlite'))
    try {
      db.exec('PRAGMA trusted_schema=OFF; BEGIN IMMEDIATE; UPDATE automations SET paused=1,due=NULL')
      if (hasTable(db, 'event_rules')) {
        for (const row of db.prepare('SELECT id FROM event_rules WHERE enabled=1').all())
          db.prepare('UPDATE event_rules SET enabled=0,revision=? WHERE id=?').run(randomUUID(), row.id)
        db.exec(
          "UPDATE runs SET phase='cancelled',unread=0,finished=unixepoch()*1000 WHERE phase='approval' AND id IN (SELECT run FROM event_effects)",
        )
      }
      if (hasTable(db, 'agent_jobs')) {
        for (const row of db.prepare("SELECT id FROM agent_jobs WHERE phase='queued'").all())
          db.prepare("UPDATE agent_jobs SET phase='cancelled',revision=?,finished=? WHERE id=?").run(
            randomUUID(),
            Date.now(),
            row.id,
          )
      }
      db.exec('COMMIT')
    } finally {
      db.close()
    }
    return to
  } catch (error) {
    await rm(to, { recursive: true, force: true })
    throw error
  } finally {
    lock.close()
  }
}

export class Storage {
  root: string
  engine: Engine
  #task?: Promise<string>
  #lastTry = 0
  #automatic?: NodeJS.Timeout
  #error = ''
  constructor(root: string, engine: Engine) {
    this.root = root
    this.engine = engine
  }
  async list() {
    const dir = join(this.root, 'backups')
    if (!(await metadata(dir))?.isDirectory()) return []
    return (await readdir(dir, { withFileTypes: true }))
      .filter((x) => x.isDirectory() && name.test(x.name))
      .map((x) => x.name)
      .sort()
      .reverse()
  }
  async health() {
    const disk = await statfs(this.root)
    return { free: disk.bavail * disk.bsize, error: this.#error }
  }
  async retention() {
    const list = await this.list()
    const policy = this.engine.backupPolicy()
    let total = 0
    const review = []
    for (const id of list) {
      const bytes = await size(join(this.root, 'backups', id))
      total += bytes
      const expired = !!policy.keepDays && Number(id.split('-')[1]) < Date.now() - policy.keepDays * 86400000
      const excess = !!policy.backupGB && total > policy.backupGB * 1024 ** 3
      if (id !== list[0] && (expired || excess)) review.push({ id, bytes, expired, excess })
    }
    return review
  }
  remove(id: string) {
    return this.#exclusive(async () => {
      if (!name.test(id) || !(await this.retention()).some((x) => x.id === id))
        throw new InputError('정리 대상 백업을 다시 확인하세요.')
      const base = join(this.root, 'backups')
      const current = await this.list()
      if (!current[0] || id === current[0]) throw invalid()
      await verifySnapshot(join(base, current[0]))
      await verifySnapshot(join(base, id))
      await rm(join(base, id), { recursive: true })
      return id
    })
  }
  async info() {
    const disk = await statfs(this.root)
    const [database, wal, transcripts, profiles, staff, backups] = await Promise.all(
      ['orbit.sqlite', 'orbit.sqlite-wal', 'sessions', 'spaces', 'staff', 'backups'].map((n) =>
        size(join(this.root, n)),
      ),
    )
    return {
      root: this.root,
      free: disk.bavail * disk.bsize,
      database: database + wal,
      transcripts,
      profiles,
      staff,
      backups,
      snapshots: await this.list(),
      review: await this.retention(),
      history: this.engine.historySizes(),
      error: this.#error,
      busy: !!this.#task,
    }
  }
  #closed = false
  async #exclusive(task: () => Promise<string>) {
    if (this.#closed || this.#task || !this.engine.beginSnapshot())
      throw new InputError('실행 중인 업무나 업데이트가 끝난 뒤 다시 시도하세요.')
    this.#task = task()
    try {
      return await this.#task
    } finally {
      this.#task = undefined
      this.engine.endSnapshot()
    }
  }
  create() {
    return this.#exclusive(async () => {
      try {
        const disk = await statfs(this.root)
        if (
          disk.bavail * disk.bsize <
          Math.max(
            256 * 1024 ** 2,
            (await size(join(this.root, 'sessions'))) +
              (await size(join(this.root, 'orbit.sqlite'))) +
              (await size(join(this.root, 'orbit.sqlite-wal'))),
          )
        )
          throw new InputError('백업할 디스크 공간이 부족합니다.')
        const id = await makeSnapshot(this.root)
        this.#error = ''
        return id
      } catch (error) {
        this.#error =
          error instanceof InputError ? error.message : '백업에 실패했습니다. 저장공간과 권한을 확인하세요.'
        throw new InputError(this.#error)
      }
    })
  }
  restore(id: string) {
    return this.#exclusive(async () => {
      if (!name.test(id) || !(await this.list()).includes(id)) throw new InputError('복원할 백업이 없습니다.')
      const dir = join(this.root, 'restored')
      await ensureDir(dir)
      return restoreSnapshot(join(this.root, 'backups', id), join(dir, 'copy-' + randomUUID()))
    })
  }
  start(interval: () => number) {
    this.#automatic = setInterval(() => {
      const days = interval()
      if (!days || this.engine.rollout().working || Date.now() - this.#lastTry < 3600000) return
      this.#lastTry = Date.now()
      void this.list()
        .then(async (list) => {
          if (!list.length || Date.now() - Number(list[0].split('-')[1]) >= days * 86400000)
            await this.create()
        })
        .catch(() => {
          this.#error ||= '자동 백업을 완료하지 못했습니다.'
        })
    }, 60000)
    this.#automatic.unref()
  }
  async close() {
    this.#closed = true
    clearInterval(this.#automatic)
    await this.#task?.catch(() => {})
  }
}
