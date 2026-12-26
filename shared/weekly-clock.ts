// Weekly subset of five-field cron. Never interpret unsupported calendar fields as wildcards.
function values(field: string, max: number) {
  const result = new Set<number>()
  for (const part of field.split(',')) {
    const match = /^(\*|\d{1,2})(?:-(\d{1,2}))?(?:\/(\d{1,2}))?$/.exec(part)
    if (!match) return null
    const [, start, end, step] = match
    const all = start === '*'
    if ((all && end) || (!all && !end && step)) return null
    const first = all ? 0 : Number(start)
    const last = all ? max : Number(end ?? start)
    const stride = Number(step ?? 1)
    if (first > last || last > max || stride < 1 || stride > max + 1) return null
    for (let n = first; n <= last; n += stride) result.add(n)
  }
  return [...result].sort((a, b) => a - b)
}

export function weeklyClock(expression: string) {
  if (expression.length > 128) return null
  const fields = expression.trim().split(/\s+/)
  if (fields.length !== 5 || fields[2] !== '*' || fields[3] !== '*') return null
  const minutes = values(fields[0], 59)
  const hours = values(fields[1], 23)
  const days = values(fields[4], 6)
  if (!minutes || !hours || !days) return null
  return { minutes, hours, days }
}

export function nextWeekly(expression: string, now: number) {
  const clock = weeklyClock(expression)
  if (!clock) return null
  const kst = 9 * 3600000
  const date = new Date(now + kst)
  const midnight = date.setUTCHours(0, 0, 0, 0) - kst
  for (let delta = 0; delta <= 7; delta++) {
    if (!clock.days.includes((date.getUTCDay() + delta) % 7)) continue
    for (const hour of clock.hours) {
      const base = midnight + (delta * 24 + hour) * 3600000
      if (base + 3600000 <= now) continue
      for (const minute of clock.minutes) {
        const due = base + minute * 60000
        if (due > now) return due
      }
    }
  }
  return null
}
