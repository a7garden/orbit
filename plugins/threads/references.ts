// References are prompt text, never an instruction to fetch or attach file contents.
export const fileType = 'application/x-orbit-project-path'

const separator = /[\s,;:!?，。、；：！？)\]}]/u

export function fileToken(draft: string, caret: number) {
  if (caret < 0 || caret > draft.length) return
  const token = /(?:^|\s)(@(?:"((?:[^"\\\n]|\\")*)|([^@"\s\\]*)))$/u.exec(draft.slice(0, caret))
  if (!token || (token[3] && separator.test(token[3].at(-1)!))) return
  const parts = (token[2] ?? token[3]).replaceAll('\\"', '"').split('/')
  const query = parts.pop()!
  if (parts.length > 24 || parts.some((p) => !p || p.startsWith('.')) || query.startsWith('.')) return
  return { path: parts.join('/'), query: query.toLowerCase(), start: caret - token[1].length }
}

export function fileReference(path: string) {
  return '@' + (/^[\p{L}\p{N}_.\/-]+$/u.test(path) ? path : JSON.stringify(path))
}

// Complete the segment under the caret without duplicating the remaining
// characters of an existing path. Keep any prose after the path intact.
export function completeReference(draft: string, caret: number, path: string, folder: boolean) {
  const token = fileToken(draft, caret)
  if (!token) return
  const tail = draft.slice(caret)
  const quoted = draft.startsWith('@"', token.start)
  const end = quoted
    ? (/^(?:[^"\\\n]|\\")*"/.exec(tail)?.[0].length ?? 0)
    : /^[\p{L}\p{N}_.\/-]*/u.exec(tail)![0].length
  const suffix = tail.slice(end)
  const reference = fileReference(path)
  const prefix = draft.slice(0, token.start)
  if (folder) {
    const open = prefix + (reference.endsWith('"') ? reference.slice(0, -1) : reference) + '/'
    return { text: open + suffix, caret: open.length }
  }
  // Step past the delimiter even when it was already there. Otherwise the
  // completed token reopens the list and consumes the next Enter.
  const rest = separator.test(suffix.charAt(0)) ? suffix : ' ' + suffix
  return { text: prefix + reference + rest, caret: prefix.length + reference.length + 1 }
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
