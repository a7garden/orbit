import { readTasks } from '../../shared/tasks.ts'

// Use short references only. Never turn a code block, URL, or proposed action
// into a command, or treat a suggestion as the user's approval.
function topic(value?: string) {
  const name = value?.replace(/\*\*|\x60/g, '').trim()
  if (
    !name ||
    !/^[\p{L}\d][\p{L}\d ._+-]{1,30}$/u.test(name) ||
    /\d{6}|[a-zA-Z\d]{18}|^(요약|결론|결과|다음 단계|작업 목록|변경 사항|검증 결과|테스트|정리)$/u.test(name)
  )
    return ''
  return name
}

export function nextMessage(prompt: string, answer: string) {
  const tasks = readTasks(answer)
  const issue = topic(tasks.find((t) => t.status === 'failed')?.label)
  const next = topic(tasks.find((t) => t.status === 'pending')?.label)
  if (issue) return `‘${issue}’ 단계가 실패한 원인을 찾아 줘.`
  if (next) return `‘${next}’ 단계에 필요한 준비 사항을 알려 줘.`

  const body = answer.replace(/(```|~~~)[\s\S]*?(?:\1|$)/g, '')
  const heading = body.match(/^#{1,4}\s+([^\n]+)/m)?.[1]
  const file = body.match(/`(?:[\w.-]+\/)*([\w.-]+\.[a-z]{1,6})`/i)?.[1]
  const subject = prompt.match(
    /^([^\n]{2,30}?)(?:을|를|에 대해)?\s+(?:비교|분석|검토|조사|설명|수정|구현|개선|정리)(?:해|해줘|해 줘|해주세요|해 주세요)?[.?!]?$/u,
  )?.[1]
  const name = topic(heading) || topic(subject) || topic(file)
  const lead = name ? `‘${name}’ 관련 ` : ''
  let result = ''
  if (/실패|오류|에러|failed|error/i.test(body) && !/(?:실패|오류)\s*(?:없|0)|0 failed/i.test(body))
    result = lead + '문제의 원인과 해결 방법을 정리해 줘.'
  else if (/비교|선택지|장단점|대안/.test(body + prompt))
    result = name
      ? `‘${name}’ 중 어떤 선택이 내 상황에 맞는지 알려 줘.`
      : '어느 쪽을 추천하는지 이유도 알려 줘.'
  else if (/테스트|검증|수정|커밋|구현|작업 목록|tests?\b/i.test(body) || file)
    result = lead + '변경 사항을 확인하는 방법을 알려 줘.'
  else if (/출처|조사|보고서/.test(body + prompt)) result = lead + '주요 근거와 출처를 표로 정리해 줘.'
  else if (name) result = `‘${name}’에 대해 구체적인 예를 들어 줘.`
  else if (body.length > 350) result = '핵심만 세 줄로 요약해 줘.'
  return result === prompt.trim() ? '' : result
}
