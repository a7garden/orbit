// Resolve only displayable project paths. The file panel still enumerates through listFolder.
export function projectLink(root: string, raw: string) {
  try {
    const value = decodeURIComponent(raw.split(/[?#]/, 1)[0])
    if (!value || value.length > 2048 || value.startsWith('//') || /[\x00-\x1f\\]/.test(value)) return
    const absolute = value.startsWith('file:///') ? value.slice(7) : value
    if (/^[a-z][a-z0-9+.-]*:/i.test(absolute)) return
    if (absolute.startsWith('/') && !absolute.startsWith(root + '/')) return
    const path = (
      absolute.startsWith('/') ? absolute.slice(root.length + 1) : absolute.replace(/^\.\//, '')
    ).split('/')
    if (path.length > 41 || path.some((n) => !n || n.startsWith('.'))) return
    return path
  } catch {
    return
  }
}
