// Stable artwork IDs: keep these aligned with the palettes in web/marks.tsx.
export function autoIcon(name: string, project: boolean, used: Iterable<string | null | undefined> = []) {
  const seed = name.trim().toLowerCase()
  const hash = Array.from(seed).reduce(
    (h, ch) => Math.imul(h ^ ch.codePointAt(0)!, 16777619) >>> 0,
    2166136261,
  )
  const taken = new Set(used)
  if (!project) {
    const preferred = /리서|연구|조사|research/.test(seed)
      ? 1
      : /게임|game|우주/.test(seed)
        ? 4
        : /디자인|아트|design/.test(seed)
          ? 7
          : /개발|코드|개발자|dev|엔지니어/.test(seed)
            ? 8
            : /검토|테스트|qa/.test(seed)
              ? 3
              : hash % 9
    for (let i = 0; i < 9; i++) {
      const key = 'crew:' + ((preferred + i) % 9)
      if (!taken.has(key)) return key
    }
  }
  const glyph = project
    ? /게임|game|studio/.test(seed)
      ? 3
      : /web|웹|site/.test(seed)
        ? 4
        : /앱|app/.test(seed)
          ? 14
          : /디자인|design|그림/.test(seed)
            ? 5
            : /코드|api|개발/.test(seed)
              ? 2
              : 1 + (hash % 17)
    : hash % 18
  for (let i = 0; i < 180; i++) {
    const key = ((glyph + Math.floor(i / 10)) % 18) + ':' + ((Math.floor(hash / 19) + i) % 10)
    if (!taken.has(key)) return key
  }
  return glyph + ':' + (hash % 10)
}
