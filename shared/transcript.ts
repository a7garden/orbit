import type { Direction } from './model.ts'

// Only visible transcript fields. Never match request IDs or private run context.
// Both the SQLite search and the loaded activity list pass a lower-case query.
export function transcriptExcerpt(
  query: string,
  fields: unknown[],
  directions?: Pick<Direction, 'prompt' | 'priorReply'>[],
) {
  for (const source of [...fields, ...(directions?.flatMap((d) => [d.prompt, d.priorReply]) ?? [])]) {
    if (typeof source !== 'string') continue
    const index = source.toLowerCase().indexOf(query)
    if (index < 0) continue
    const start = Math.max(0, index - 48)
    const end = start + 230
    return (start ? '…' : '') + source.slice(start, end) + (source.length > end ? '…' : '')
  }
}
