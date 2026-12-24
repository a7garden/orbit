import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { Design, Library } from '../plugins/studio/contract.ts'
import type { Command } from '../shared/model.ts'
import { InputError } from './input-error.ts'
type StudioCommand = Exclude<Extract<Command, { type: `studio.${string}` }>, { type: 'studio.generate' }>
export class Studio {
  #db: DatabaseSync
  constructor(db: DatabaseSync) {
    this.#db = db
  }
  library(project: string): Library {
    const db = this.#db
    return {
      releases: db
        .prepare('SELECT id,name,parent,created FROM studio_versions WHERE draft IS NULL ORDER BY rowid DESC')
        .all() as unknown as Library['releases'],
      drafts: db
        .prepare('SELECT id,name,parent,html,created FROM studio_versions WHERE draft=? ORDER BY rowid DESC')
        .all(project) as unknown as Design[],
      bindings: Object.fromEntries(
        db
          .prepare('SELECT target,release FROM studio_views WHERE project=?')
          .all(project)
          .map((r) => [String(r.target), String(r.release)]),
      ),
    }
  }
  release(id: string) {
    const row = this.#db
      .prepare('SELECT id,name,parent,html,created FROM studio_versions WHERE id=? AND draft IS NULL')
      .get(id)
    if (!row) throw new InputError('공개된 앱 버전을 찾지 못했습니다.')
    return row as unknown as Design
  }
  current(project: string, target: string) {
    return (
      this.#db.prepare('SELECT release FROM studio_views WHERE project=? AND target=?').get(project, target)
        ?.release ?? null
    )
  }
  propose(project: string, d: { name: string; html: string; parent?: string }) {
    if (d.parent) this.release(d.parent)
    if (this.#db.prepare('SELECT 1 FROM studio_versions WHERE draft=? LIMIT 1 OFFSET 19').get(project))
      throw new InputError('앱 초안을 먼저 정리하세요.')
    return this.#insert(d, project)
  }
  #insert(d: { name: string; html: string; parent?: string }, draft: string | null) {
    const id = randomUUID()
    this.#db
      .prepare('INSERT INTO studio_versions(id,name,html,parent,draft,created) VALUES(?,?,?,?,?,?)')
      .run(id, d.name, d.html, d.parent ?? null, draft, Date.now())
    return id
  }
  change(c: StudioCommand, create: (name: string) => string) {
    const db = this.#db
    if (c.type === 'studio.dismiss' || (c.type === 'studio.publish' && c.draft)) {
      if (!db.prepare('DELETE FROM studio_versions WHERE draft=? AND id=?').run(c.project, c.draft!).changes)
        throw new InputError('이미 처리한 초안입니다.')
      if (c.type === 'studio.dismiss') return c.draft
    }
    if (c.type === 'studio.publish') {
      if (c.parent) this.release(c.parent)
      return this.#insert(c, null)
    }
    if (c.release) this.release(c.release)
    const target = c.type === 'studio.open' ? create(c.name) : (c.page ?? 'home')
    if (
      target !== 'home' &&
      !db.prepare('SELECT 1 FROM project_pages WHERE project=? AND id=?').get(c.project, target)
    )
      throw new InputError('이 프로젝트의 페이지가 아닙니다.')
    if (c.type === 'studio.bind' && this.current(c.project, target) !== c.previous)
      throw new InputError('앱 선택이 변경됐습니다. 새로고침하세요.')
    if (c.type === 'studio.bind' && c.page)
      db.prepare('UPDATE project_pages SET revision=? WHERE id=?').run(randomUUID(), c.page)
    db.prepare('DELETE FROM studio_views WHERE project=? AND target=?').run(c.project, target)
    if (c.release) db.prepare('INSERT INTO studio_views VALUES(?,?,?)').run(c.project, target, c.release)
    return target
  }
}
