import { opendir, realpath } from 'node:fs/promises'
import { join } from 'node:path'
import { InputError } from '../workspace.ts'
import type { FileListView } from '../shared/model.ts'
// Names only. Exclude hidden paths and symlinks, including in ancestor components.
export async function listFolder(root: string, relative: string): Promise<FileListView> {
  const path = relative ? relative.split('/') : []
  const invalid = () => new InputError('프로젝트 안의 일반 폴더만 열 수 있습니다.')
  if (
    relative.length > 2048 ||
    path.length > 40 ||
    path.some(
      (p) =>
        !p ||
        p.startsWith('.') ||
        p.includes('\0') ||
        (process.platform === 'win32' && /[\\:]|[. ]$/.test(p)),
    )
  )
    throw invalid()
  const dir = join(root, ...path)
  try {
    if ((await realpath(root)) !== root || (await realpath(dir)) !== dir) throw invalid()
    const entries: FileListView['entries'] = []
    let truncated = false
    for await (const item of await opendir(dir)) {
      if (item.name.startsWith('.') || (!item.isDirectory() && !item.isFile())) continue
      if (entries.length === 500) {
        truncated = true
        break
      }
      entries.push({ name: item.name, folder: item.isDirectory() })
    }
    entries.sort(
      (a, b) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name, 'ko', { numeric: true }),
    )
    return { entries, truncated }
  } catch {
    throw invalid()
  }
}
