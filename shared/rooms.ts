import type { Thread } from './model.ts'

export function roomMembers(room: Thread, threads: Thread[]) {
  return (room.members ?? []).flatMap((id) => threads.find((t) => t.id === id && t.kind === 'staff') ?? [])
}

export type Audience = { bots: Thread[]; directed: boolean; error?: string }
type Tag = { start: number; end: number; bot?: Thread }
function tags(prompt: string, members: Thread[]) {
  const names = [...members].sort((a, b) => b.name.length - a.name.length)
  const result: Tag[] = []
  const token = /(?:^|[\s,，])@/gu
  for (let hit = token.exec(prompt); hit; hit = token.exec(prompt)) {
    const start = token.lastIndex - 1
    const rest = prompt.slice(token.lastIndex)
    const bot = names.find(
      (b) => rest.startsWith(b.name) && /^(?:$|[\s,:!?，。！？：.·;])/u.test(rest.slice(b.name.length)),
    )
    if (bot) token.lastIndex += bot.name.length
    result.push({ start, end: token.lastIndex, bot })
  }
  return result
}
export function toggleRecipient(prompt: string, members: Thread[], bot?: Thread) {
  const matches = tags(prompt, members)
  if (bot && !matches.some((m) => m.bot?.id === bot.id)) return '@' + bot.name + ' ' + prompt
  let text = prompt
  for (const m of matches.reverse()) {
    if (!m.bot || (bot && m.bot.id !== bot.id)) continue
    text = text.slice(0, m.start) + text.slice(m.end).replace(/^ +/, '')
  }
  return text.trimStart()
}
// Keep routing identical in the browser, API and terminal. A mistyped @name
// must never silently fan out. Email addresses and inline @ signs aren't tags.
export function audience(prompt: string, members: Thread[]): Audience {
  const picks = new Set<string>()
  for (const { bot } of tags(prompt, members)) {
    if (!bot) return { bots: [], directed: true, error: '@ 뒤에 참여 봇 이름을 입력하고 한 칸 띄워 주세요.' }
    if (bot.archived || bot.paused)
      return { bots: [], directed: true, error: bot.name + ' 봇은 지금 응답할 수 없어요.' }
    picks.add(bot.id)
  }
  const bots = members.filter((b) => (picks.size ? picks.has(b.id) : !b.paused && !b.archived))
  return {
    bots,
    directed: picks.size > 0,
    error: bots.length ? undefined : '응답할 봇이 없어요. 참여 봇을 확인해 주세요.',
  }
}
