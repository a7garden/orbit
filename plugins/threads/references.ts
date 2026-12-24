// References are prompt text, never an instruction to fetch or attach file contents.
export const fileType = 'application/x-orbit-project-path'

export function fileToken(draft: string, caret: number) {
  if (caret < 0 || caret > draft.length) return
  const token = /(?:^|\s)(@(?:"([^"\\\n]*)|([^@"\s\\]*)))$/u.exec(draft.slice(0, caret))
  if (!token) return
  const parts = (token[2] ?? token[3]).split('/')
  const query = parts.pop()!
  if (parts.length > 24 || parts.some((p) => !p || p.startsWith('.')) || query.startsWith('.')) return
  return { path: parts.join('/'), query: query.toLowerCase(), start: caret - token[1].length }
}

export function fileReference(path: string) {
  return '@' + (/^[\p{L}\p{N}_.\/-]+$/u.test(path) ? path : JSON.stringify(path))
}

export function droppedFile(data: string, project: string) {
  try {
    const item = JSON.parse(data)
    if (
      item.project !== project ||
      typeof item.path !== 'string' ||
      item.path.length > 4096 ||
      /[\\\x00-\x1f]/.test(item.path) ||
      item.path.split('/').some((s: string) => !s || s.startsWith('.'))
    )
      return
    return fileReference(item.path)
  } catch {
    return
  }
}

export function insertReference(thread: string, value: string) {
  window.dispatchEvent(new CustomEvent('orbit-reference', { detail: { thread, value } }))
}
