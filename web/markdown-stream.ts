import { marked, type Token } from 'marked'

export type Draft = { source: string; tokens: Token[]; boundary: number; count: number }

// Never split inside a token (including fenced code and loose lists). A reference
// definition can change earlier links; in that case let marked see the whole document.
export function parseDraft(source: string, previous?: Draft): Draft {
  const reusable = !source.includes('\r') && !/^ {0,3}\[.+?\]:/m.test(source)
  const base = reusable && previous && source.startsWith(previous.source) ? previous : undefined
  let boundary = base?.boundary ?? 0
  let count = base?.count ?? 0
  const tokens = base?.tokens.slice(0, count) ?? []
  const tail = marked.lexer(source.slice(boundary), { gfm: true, breaks: true })
  let cursor = boundary
  for (const token of tail) {
    tokens.push(token)
    cursor += token.raw.length
    // Keep the last block open even after blank lines: e.g. a following list item.
    if (reusable && token.type === 'space' && cursor < source.length && token.raw.includes('\n\n')) {
      boundary = cursor
      count = tokens.length
    }
  }
  return { source, tokens, boundary, count }
}
