// Never render a model's explanation, markup, or multi-line answer as a tab label.
export function sessionTitle(raw: string) {
  const title = raw
    .trim()
    .replace(/^["“‘']|["”’']$/gu, '')
    .trim()
  if (
    !title ||
    title.length > 72 ||
    Array.from(title).length > 36 ||
    /[<>\x00-\x1f\x7f\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(title)
  )
    return
  return title.replace(/\s+/gu, ' ')
}

export const titleInstruction =
  '첫 요청의 핵심 작업을 구체적인 한국어 제목 한 줄로 요약하세요. 2~6어절, 최대 36자. ' +
  '제목에 비밀값, 개인정보, 따옴표, 마크다운, 설명은 넣지 마세요.'

// CLI engines have no isolated completion API. Use their own reply, not a different provider.
export const cliTitleGuide =
  '최종 답변 뒤 별도 줄에 <orbit-title>제목</orbit-title>을 한 번 덧붙이세요. ' + titleInstruction

// Hold only the possible suffix across CLI stdout chunks; don't flash metadata in the chat.
export function titleProgress(emit: (delta: string) => void) {
  let pending = ''
  const marker = '\n<orbit-title>'
  return (delta: string) => {
    pending += delta
    const start = pending.indexOf(marker)
    if (start >= 0) {
      if (start) emit(pending.slice(0, start))
      pending = marker
      return
    }
    const last = pending.lastIndexOf('\n')
    const hold = last >= 0 && marker.startsWith(pending.slice(last)) ? last : pending.length
    if (hold) emit(pending.slice(0, hold))
    pending = pending.slice(hold)
  }
}

export function splitTitle(answer: string) {
  const match = /\r?\n<orbit-title>([^<>\r\n]*)<\/orbit-title>\s*$/u.exec(answer)
  const body = match && answer.slice(0, match.index).trimEnd()
  return body && match ? { body, title: sessionTitle(match[1]) } : { body: answer, title: undefined }
}
