// Resolve only displayable project paths. The file panel still enumerates through listFolder.
export function projectLink(root: string, raw: string) {
  try {
    const windows = /^[a-z]:[\\/]/i.test(root)
    const normalize = (s: string) => (windows ? s.replaceAll('\\', '/') : s)
    const value = normalize(decodeURIComponent(raw.split(/[?#]/, 1)[0]))
    if (!value || value.length > 2048 || value.startsWith('//') || /[\x00-\x1f\\]/.test(value)) return
    const absolute = value.startsWith('file:///') ? value.slice(windows ? 8 : 7) : value
    const prefix = normalize(root).replace(/\/$/, '') + '/'
    const rooted = windows ? /^[a-z]:\//i.test(absolute) : absolute.startsWith('/')
    if (
      rooted &&
      !(windows ? absolute.toLowerCase().startsWith(prefix.toLowerCase()) : absolute.startsWith(prefix))
    )
      return
    const relative = rooted ? absolute.slice(prefix.length) : absolute.replace(/^\.\//, '')
    if (/^[a-z][a-z0-9+.-]*:/i.test(relative) || (windows && relative.includes(':'))) return
    const path = relative.split('/')
    if (path.length > 41 || path.some((n) => !n || n.startsWith('.'))) return
    return path
  } catch {
    return
  }
}
