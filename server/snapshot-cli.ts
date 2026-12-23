import { DatabaseSync } from 'node:sqlite'
import { lstatSync, existsSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { newFolder, verifySnapshot, restoreSnapshot, writeSnapshot } from './storage.ts'

export async function backupCommand(
  action: string,
  path: string,
  flags: { data?: string; approve?: string },
) {
  if (action === 'create') {
    const root = realpathSync(flags.data ?? join(homedir(), '.orbit'))
    const target = await newFolder(root, path)
    if (!lstatSync(join(root, 'orbit.sqlite')).isFile() || existsSync(join(root, '.deploying')))
      throw Error('운영 폴더와 업데이트 상태를 확인하세요.')
    const lockFile = join(root, 'host.lock')
    const entry = lstatSync(lockFile, { throwIfNoEntry: false })
    if (entry && (!entry.isFile() || entry.nlink !== 1)) throw Error('잠금 파일을 확인하세요.')
    const lock = new DatabaseSync(lockFile)
    try {
      try {
        lock.exec('BEGIN EXCLUSIVE')
      } catch {
        throw Error('호스트를 중지한 뒤 백업하세요.')
      }
      return await writeSnapshot(root, target)
    } finally {
      lock.close()
    }
  }
  if (action !== 'verify' && action !== 'restore') throw Error('orbit backup create|verify|restore DIRECTORY')
  const summary = await verifySnapshot(path)
  if (action === 'verify') return summary
  if (!flags.data || flags.approve !== summary.digest)
    throw Error('verify 결과의 digest를 --approve로, 새 폴더를 --data로 지정하세요.')
  await restoreSnapshot(path, flags.data, flags.approve)
  return summary
}
