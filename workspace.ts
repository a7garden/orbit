import { nativeToolNote } from './server/tools.ts'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import {
  layers,
  nextDue,
  type Automation,
  type AutomationInput,
  type Command,
  type Group,
  type Pack,
  type Project,
  type Run,
  type Thread,
  type View,
} from './shared/model.ts'

export class InputError extends Error {}
function required(value: string) {
  if (!value?.trim()) throw new InputError('값을 입력하세요.')
  return value.trim()
}

function directory(folder: string) {
  try {
    const path = realpathSync(required(folder))
    if (statSync(path).isDirectory()) return path
  } catch {
    /* one error, no system paths in the response */
  }
  throw new InputError('Mac에 있는 폴더의 절대 경로를 확인하세요.')
}

type AutomationRow = Omit<Automation, 'schedule'> & { schedule: string }
type Target = Thread & { session: string | null }
const asAutomation = (r: AutomationRow): Automation => ({ ...r, schedule: JSON.parse(r.schedule) })
const threadMark = "(SELECT icon FROM marks WHERE owner='bot:' || threads.id) AS icon"
const projectFields = "projects.*, (SELECT icon FROM marks WHERE owner='project:' || projects.id) AS icon"
const threadFields = 'id,kind,name,role,project,paused,archived,' + threadMark

export class Workspace {
  #db: DatabaseSync
  constructor(path: string) {
    this.#db = new DatabaseSync(path)
    this.#db.exec(readFileSync(new URL('./server/schema.sql', import.meta.url), 'utf8'))
    if (!this.#all<{ name: string }>('PRAGMA table_info(runs)').some((c) => c.name === 'native_app')) {
      this.#db.exec('ALTER TABLE runs ADD COLUMN native_app TEXT')
    }
    if (!this.#all<{ name: string }>('PRAGMA table_info(threads)').some((c) => c.name === 'archived')) {
      this.#db.exec('ALTER TABLE threads ADD COLUMN archived INTEGER NOT NULL DEFAULT 0')
    }
  }
  #mark(owner: string, icon?: string | null) {
    if (icon === undefined) return
    if (icon === null) {
      this.#write('DELETE FROM marks WHERE owner=?', owner)
      return
    }
    let picture: Buffer | null = null
    if (icon.startsWith('data:')) {
      picture = Buffer.from(icon.slice(icon.indexOf(',') + 1), 'base64')
      if (
        picture.length < 45 ||
        picture.length > 49152 ||
        picture.toString('hex', 0, 16) !== '89504e470d0a1a0a0000000d49484452' ||
        picture.readUInt32BE(16) !== 96 ||
        picture.readUInt32BE(20) !== 96 ||
        picture.toString('hex', picture.length - 8) !== '49454e44ae426082'
      )
        throw new InputError('아이콘을 읽지 못했습니다. 다른 이미지를 선택하세요.')
      icon = 'pic:' + randomUUID()
    }
    this.#write('INSERT OR REPLACE INTO marks(owner,icon,picture) VALUES(?,?,?)', owner, icon, picture)
  }
  picture(id: string) {
    return this.#all<{ picture: Uint8Array }>(
      'SELECT picture FROM marks WHERE icon=?',
      ['pic:', id].join(''),
    )[0]?.picture
  }
  close() {
    this.#db.close()
  }
  #all<T>(sql: string, ...values: SQLInputValue[]) {
    return this.#db.prepare(sql).all(...values) as unknown as T[]
  }
  #one<T>(sql: string, ...values: SQLInputValue[]): T {
    const result = this.#db.prepare(sql).get(...values)
    if (!result) throw new InputError('대상을 찾을 수 없습니다. 화면을 새로고침하세요.')
    return result as T
  }
  #write(sql: string, ...args: SQLInputValue[]) {
    return this.#db.prepare(sql).run(...args).changes
  }
  #transaction<T>(fn: () => T) {
    this.#db.exec('BEGIN IMMEDIATE')
    try {
      const value = fn()
      this.#db.exec('COMMIT')
      return value
    } catch (error) {
      this.#db.exec('ROLLBACK')
      throw error
    }
  }
  addGroup(id: string, instructions: string, parent: string | null = null) {
    this.#write('INSERT INTO groups_tree VALUES (?, ?, ?)', required(id), parent, instructions.trim())
  }
  updateGroup(id: string, instructions: string) {
    if (
      !this.#write('UPDATE groups_tree SET instructions = ? WHERE id = ?', instructions.trim(), required(id))
    ) {
      throw new InputError('그룹을 찾을 수 없습니다.')
    }
  }
  addProject(id: string, folder: string, group: string | null = null) {
    if (!folder.startsWith('/')) throw new InputError('Mac의 절대 경로를 입력하세요.')
    this.#write('INSERT INTO projects VALUES (?, ?, ?)', required(id), directory(folder), group)
  }
  project(id: string) {
    const project = this.#one<Project>(
      'SELECT ' + projectFields + ' FROM projects WHERE id = ?',
      required(id),
    )
    const groups = this.#all<Group>(
      `
      WITH RECURSIVE lineage(id, parent, instructions, depth) AS (
        SELECT id,parent,instructions,0 FROM groups_tree WHERE id = ?
        UNION ALL
        SELECT g.id,g.parent,g.instructions,l.depth+1
          FROM lineage l JOIN groups_tree g ON g.id = l.parent
      ) SELECT id,parent,instructions FROM lineage ORDER BY depth DESC
    `,
      project.group_id,
    )
    return { ...project, groups, packs: this.#packs(id) }
  }
  #packs(id: string) {
    return this.#all<{ pack: string }>('SELECT pack FROM membership WHERE project=? ORDER BY rowid', id).map(
      (r) => r.pack,
    )
  }
  #rules() {
    return {
      global: this.#all<{ value: string }>("SELECT value FROM settings WHERE id='global'")[0]?.value ?? '',
      packs: this.#all<Pack>('SELECT * FROM packs ORDER BY id'),
      groups: this.#all<Group>('SELECT * FROM groups_tree ORDER BY id'),
    }
  }
  target(id: string) {
    return this.#one<Target>('SELECT threads.*,' + threadMark + ' FROM threads WHERE id=?', id)
  }
  run(id: string) {
    return this.#one<Run>('SELECT * FROM runs WHERE id=?', id)
  }
  #automation(id: string) {
    return asAutomation(this.#one<AutomationRow>('SELECT * FROM automations WHERE id=?', id))
  }
  view(mode: View['mode'], limit = 100, thread?: string): View {
    const filter = thread ? 'WHERE thread=?' : ''
    const window: SQLInputValue[] = thread ? [thread, limit] : [limit]
    const earlier = !!this.#all(
      `SELECT 1 FROM runs ${filter} ORDER BY rowid DESC LIMIT 1 OFFSET ?`,
      ...window,
    ).length
    return {
      mode,
      earlier,
      ...this.#rules(),
      projects: this.#all<Project>('SELECT ' + projectFields + ' FROM projects ORDER BY id').map((p) => ({
        ...p,
        packs: this.#packs(p.id),
      })),
      threads: this.#all<Thread>('SELECT ' + threadFields + ' FROM threads ORDER BY rowid'),
      automations: this.#all<AutomationRow>('SELECT * FROM automations ORDER BY rowid').map(asAutomation),
      runs: this.#all<Run>(
        `SELECT id,thread,automation,title,native_app,prompt,created,phase,revision,result,unread,finished,
        CASE WHEN phase='approval' THEN context ELSE '' END AS context FROM runs WHERE rowid IN (
          SELECT rowid FROM (SELECT rowid FROM runs ${filter} ORDER BY rowid DESC LIMIT ?)
          UNION SELECT rowid FROM runs WHERE unread=1 OR phase IN ('queued','starting','running','approval')
          UNION SELECT MAX(rowid) FROM runs WHERE automation IS NOT NULL GROUP BY automation
        ) ORDER BY rowid`,
        ...window,
      ),
    }
  }
  #context(thread: Thread, nativeApp?: string | null) {
    const project = thread.project ? this.project(thread.project) : undefined
    const source = layers(this.#rules(), project)
    if (thread.role) source.unshift({ label: '봇 · ' + thread.name, instructions: thread.role })
    if (project) source.push({ label: '프로젝트 · ' + project.id, instructions: project.folder })
    const context = source
      .filter((s) => s.instructions)
      .map((s) => '[' + s.label + ']\n' + s.instructions)
      .join('\n\n')
    if (context.length > 80000) throw new InputError('적용 지침이 너무 깁니다. 8만 자 이내로 줄이세요.')
    return [context, nativeApp ? nativeToolNote(nativeApp) : ''].filter(Boolean).join('\n\n')
  }

  execute(c: Command, now = Date.now()): string {
    return this.#transaction(() => {
      switch (c.type) {
        case 'global.save':
          this.#write("INSERT OR REPLACE INTO settings VALUES ('global',?)", c.instructions)
          return 'global'
        case 'group.add':
          this.addGroup(c.id, c.instructions, c.parent)
          return c.id
        case 'group.edit': {
          const loop = this.#all(
            `WITH RECURSIVE children(id) AS (
            SELECT id FROM groups_tree WHERE id=?
            UNION SELECT g.id FROM groups_tree g JOIN children ON g.parent=children.id
          ) SELECT id FROM children WHERE id=?`,
            c.id,
            c.parent,
          )
          if (loop.length) throw new InputError('자기 자신이나 하위 그룹으로 이동할 수 없습니다.')
          this.updateGroup(c.id, c.instructions)
          this.#write('UPDATE groups_tree SET parent=? WHERE id=?', c.parent, c.id)
          return c.id
        }
        case 'pack.save':
          this.#write(
            'INSERT INTO packs VALUES (?,?) ON CONFLICT(id) DO UPDATE SET instructions=excluded.instructions',
            c.id,
            c.instructions,
          )
          return c.id
        case 'project.add':
        case 'project.edit':
          if (c.type === 'project.add') this.addProject(c.id, c.folder, c.group)
          else {
            this.project(c.id)
            this.#write('UPDATE projects SET group_id=? WHERE id=?', c.group, c.id)
            this.#write('DELETE FROM membership WHERE project=?', c.id)
          }
          this.#mark('project:' + c.id, c.icon)
          for (const pack of c.packs) this.#write('INSERT INTO membership VALUES (?,?)', c.id, pack)
          return c.id
        case 'staff.add':
        case 'project.session': {
          const id = randomUUID()
          const staff = c.type === 'staff.add'
          this.#write(
            'INSERT INTO threads (id,kind,name,role,project) VALUES (?,?,?,?,?)',
            id,
            staff ? 'staff' : 'project',
            c.name,
            staff ? c.role : '',
            c.project,
          )
          if (staff) this.#mark('bot:' + id, c.icon)
          return id
        }
        case 'project.renameChat':
          if (!this.#write("UPDATE threads SET name=? WHERE id=? AND kind='project'", c.name, c.id))
            throw new InputError('프로젝트 대화를 찾을 수 없습니다.')
          return c.id
        case 'staff.edit':
          if (
            !this.#write("UPDATE threads SET name=?,role=? WHERE id=? AND kind='staff'", c.name, c.role, c.id)
          ) {
            throw new InputError('봇을 찾을 수 없습니다.')
          }
          this.#mark('bot:' + c.id, c.icon)
          return c.id
        case 'staff.archive': {
          const t = this.target(c.id)
          if (t.kind !== 'staff' || !!t.archived === c.archived)
            throw new InputError('봇 상태를 다시 확인하세요.')
          if (c.archived) {
            const pending = this.#all(
              "SELECT 1 FROM runs WHERE thread=? AND phase IN ('approval','queued','starting','running')",
              c.id,
            )
            if (pending.length) throw new InputError('대기 중인 요청과 진행 중인 업무를 먼저 처리하세요.')
            this.#write('UPDATE automations SET paused=1,due=NULL WHERE thread=?', c.id)
          }
          this.#write(
            'UPDATE threads SET archived=?,paused=? WHERE id=?',
            Number(c.archived),
            Number(c.archived),
            c.id,
          )
          return c.id
        }
        case 'thread.pause':
          if (this.target(c.id).archived) throw new InputError('보관된 봇입니다. 설정에서 복원하세요.')
          this.#write('UPDATE threads SET paused=? WHERE id=?', Number(c.paused), c.id)
          return c.id
        case 'message.send':
          return this.#enqueue(c.request, c.thread, c.prompt, now, undefined, c.nativeApp)
        case 'automation.save':
          return this.#saveAutomation(c, now)
        case 'automation.pause': {
          const a = this.#automation(c.id)
          if (this.target(a.thread).archived) throw new InputError('담당 봇을 먼저 복원하세요.')
          const due = c.paused ? null : nextDue(a.schedule, now)
          if (!c.paused && a.schedule.kind === 'once' && !due)
            throw new InputError('지난 예약입니다. 실행 시각을 수정하세요.')
          this.#write('UPDATE automations SET paused=?,due=? WHERE id=?', Number(c.paused), due, c.id)
          return c.id
        }
        case 'automation.run': {
          const a = this.#automation(c.id)
          if (a.paused) throw new InputError('자동화를 재개한 뒤 실행하세요.')
          return this.#enqueue(c.request, a.thread, a.prompt, now, a)
        }
        case 'run.review': {
          const run = this.run(c.id)
          if (run.phase !== 'approval' || c.revision !== run.revision)
            throw new InputError('이미 처리했거나 변경된 요청입니다.')
          if (c.decision === 'reject') this.finish(c.id, 'rejected', null, now)
          else {
            const thread = this.target(run.thread)
            if (thread.paused) throw new InputError('봇을 재개한 뒤 승인하세요.')
            if (this.#context(thread, run.native_app) !== run.context)
              throw new InputError('지침이 바뀌었습니다. 반려 후 다시 실행하세요.')
            this.#write("UPDATE runs SET phase='queued',unread=0 WHERE id=?", c.id)
          }
          return c.id
        }
        case 'run.read':
          this.run(c.id)
          this.#write("UPDATE runs SET unread=0 WHERE id=? AND phase<>'approval'", c.id)
          return c.id
        case 'run.cancel':
          if (
            !this.#write(
              "UPDATE runs SET phase='cancelled',finished=?,unread=0 WHERE id=? AND phase IN ('approval','queued')",
              now,
              c.id,
            )
          ) {
            throw new InputError('대기 중인 요청만 취소할 수 있습니다.')
          }
          return c.id
      }
    })
  }

  #saveAutomation(c: AutomationInput, now: number) {
    if (this.target(c.thread).archived || this.target(c.thread).kind !== 'staff')
      throw new InputError('담당 봇을 선택하세요.')
    const id = c.id ?? randomUUID()
    const current = c.id ? this.#automation(id) : null
    const due = nextDue(c.schedule, now)
    if (c.schedule.kind === 'once' && due === null) throw new InputError('미래 시각을 지정하세요.')
    if (current) {
      this.#write(
        `UPDATE runs SET phase='cancelled',finished=?,unread=0
        WHERE automation=? AND phase IN ('approval','queued')`,
        now,
        id,
      )
    }
    this.#write(
      `INSERT INTO automations (id,thread,name,prompt,schedule,approval,due) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET thread=excluded.thread,name=excluded.name,prompt=excluded.prompt,
      schedule=excluded.schedule,approval=excluded.approval,due=excluded.due`,
      id,
      c.thread,
      c.name,
      c.prompt,
      JSON.stringify(c.schedule),
      Number(c.approval),
      current?.paused ? null : due,
    )
    return id
  }
  #enqueue(
    id: string,
    threadId: string,
    prompt: string,
    now: number,
    automation?: Automation,
    nativeApp?: string,
  ) {
    const prior = this.#all<Run>('SELECT * FROM runs WHERE id=?', id)[0]
    if (prior) {
      if (
        prior.thread !== threadId ||
        prior.prompt !== prompt ||
        prior.native_app !== (nativeApp ?? null) ||
        prior.automation !== (automation?.id ?? null)
      ) {
        throw new InputError('다른 요청에 쓰인 ID입니다.')
      }
      return id
    }
    const thread = this.target(threadId)
    if (thread.paused) throw new InputError('일시 정지된 대화입니다.')
    const approval = automation?.approval === 1 || !!nativeApp
    this.#write(
      `INSERT INTO runs (id,thread,automation,title,native_app,prompt,context,created,phase,revision,unread)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      threadId,
      automation?.id ?? null,
      automation?.name ?? (nativeApp ? 'Mac 앱 조작 · ' + nativeApp : null),
      nativeApp ?? null,
      prompt,
      this.#context(thread, nativeApp),
      now,
      approval ? 'approval' : 'queued',
      randomUUID(),
      Number(approval),
    )
    return id
  }

  // A missed cadence is coalesced. Advancing due and creating the run commit together.
  schedule(now: number) {
    return this.#transaction(() => {
      const due = this.#all<AutomationRow>(
        `SELECT a.* FROM automations a JOIN threads t ON a.thread=t.id
        WHERE a.paused=0 AND t.paused=0 AND a.due<=? ORDER BY a.due`,
        now,
      )
      const ids: string[] = []
      for (const row of due) {
        const a = asAutomation(row)
        const pending = this.#all(
          "SELECT 1 FROM runs WHERE automation=? AND phase IN ('approval','queued','starting','running')",
          a.id,
        )
        if (!pending.length) {
          const request = randomUUID()
          try {
            this.#enqueue(request, a.thread, a.prompt, now, a)
          } catch (error) {
            if (!(error instanceof InputError)) throw error
            this.#write(
              `INSERT INTO runs (id,thread,automation,title,prompt,context,created,phase,revision,unread,result,finished)
              VALUES (?,?,?,?,?,'',?,'failed',?,1,?,?)`,
              request,
              a.thread,
              a.id,
              a.name,
              a.prompt,
              now,
              randomUUID(),
              error.message,
              now,
            )
            this.#write('UPDATE automations SET due=NULL,paused=1 WHERE id=?', a.id)
            ids.push(request)
            continue
          }
          ids.push(request)
        }
        this.#write('UPDATE automations SET due=? WHERE id=?', nextDue(a.schedule, now), a.id)
      }
      return ids
    })
  }
  claim() {
    return this.#transaction(() => {
      const row = this.#all<Run>(`SELECT r.* FROM runs r JOIN threads t ON r.thread=t.id
        WHERE r.phase='queued' AND t.paused=0 AND NOT EXISTS (
          SELECT 1 FROM runs b WHERE b.thread=r.thread AND b.phase IN ('starting','running')
        ) ORDER BY r.rowid LIMIT 1`)[0]
      if (!row) return null
      this.#write("UPDATE runs SET phase='starting' WHERE id=?", row.id)
      return this.run(row.id)
    })
  }
  inFlight() {
    return this.#all<Run>("SELECT * FROM runs WHERE phase IN ('starting','running')")
  }
  workdir(thread: Thread, root: string) {
    if (!thread.project) return resolve(root, thread.id)
    const path = this.project(thread.project).folder
    if (directory(path) !== path) throw new InputError('프로젝트 경로가 변경되었습니다.')
    return path
  }
  requireRuntime(mode: 'pi' | 'roam') {
    const other = this.#all(
      "SELECT id FROM threads WHERE session IS NOT NULL AND (substr(session,1,3)='pi:') != ? LIMIT 1",
      mode === 'pi' ? 1 : 0,
    )
    if (other.length)
      throw new InputError(
        '기존 대화와 다른 Pi 실행 방식입니다. 원래 옵션 또는 별도의 --data 폴더를 사용하세요.',
      )
  }
  bind(thread: string, session: string) {
    if (!this.#write('UPDATE threads SET session=? WHERE id=? AND session IS NULL', session, thread)) {
      throw new Error('이미 연결된 대화입니다.')
    }
  }
  running(id: string) {
    this.#write("UPDATE runs SET phase='running' WHERE id=? AND phase='starting'", id)
  }
  finish(
    id: string,
    phase: 'cancelled' | 'done' | 'failed' | 'rejected' | 'uncertain',
    result: string | null,
    now = Date.now(),
  ) {
    return this.#write(
      `UPDATE runs SET phase=?,result=?,finished=?,
      unread=CASE WHEN ? IN ('failed','uncertain') OR (?='done' AND automation IS NOT NULL) THEN 1 ELSE 0 END
      WHERE id=? AND phase IN ('starting','running','approval')`,
      phase,
      result,
      now,
      phase,
      phase,
      id,
    )
  }
}
