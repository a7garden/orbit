import { existsSync, readFileSync, watch } from 'node:fs'
import { join } from 'node:path'
import type { View } from '../shared/model.ts'

// Only the local installer writes this marker. There is no network endpoint
// to freeze, replace or restart the host. A failed rollout stays read-only
// until the next updater invocation finishes recovery.
export class Deployment {
  readonly file: string
  readonly release?: View['release']
  panels = 0
  constructor(data: string, dist: string) {
    this.file = join(data, '.deploying')
    const path = join(dist, 'release.json')
    if (existsSync(path)) {
      const { version, revision } = JSON.parse(readFileSync(path, 'utf8'))
      if (!/^[0-9a-f]{40}$/.test(revision) || !/^\d+\.\d+\.\d+$/.test(version))
        throw new Error('잘못된 배포 정보입니다.')
      this.release = { version, revision }
    }
  }
  get held() {
    return existsSync(this.file)
  }
  listen(data: string, events: EventTarget) {
    return watch(data, { persistent: false }, (_, file) => {
      if (file === '.deploying') events.dispatchEvent(new Event('change'))
    })
  }
}
