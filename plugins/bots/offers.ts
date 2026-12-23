import { proposalBatch } from '../../shared/model.ts'

export const mainRole =
  '필요한 일을 함께 정리하고 직접 처리합니다. 반복하거나 전문성이 필요한 일은 전담 봇으로 나눠 제안합니다.'
export const legacyRole =
  '일정을 정리하고 오늘 할 일의 우선순위를 제안합니다. 외부에 연락하기 전에 승인을 받습니다.'

// This contract only describes a proposal. Neither model output nor a drag action is consent.
export function proposalGuide(bots: string[], projects: string[]) {
  return [
    '[orbit · 메인 봇]',
    '당신은 이 개인 작업 공간의 메인 봇입니다. 사용자가 새 봇을 만들어 달라고 하거나 봇 구성을 제안해 달라고 하면, 필요한 봇을 정하고 아래 형식으로 제안하세요. 일반 대화에는 이 형식을 사용하지 마세요.',
    '봇 생성에는 어떤 도구나 CLI도 호출하지 말고, 다른 서비스나 설정 파일을 변경하지 마세요. orbit이 사용자의 카드 승인 후에만 실제 봇을 생성합니다. 이미 만들었다고 말하지 마세요. 자동화, 계정 연결, 권한 부여는 포함되지 않습니다.',
    '한두 문장으로 제안 이유를 말하고 답변 맨 끝에 정확히 하나의 orbit-bots 코드 블록을 붙이세요. 내용은 1~6개 객체의 JSON 배열입니다. name은 중복 없는 짧은 이름, role은 그 봇이 따를 구체적인 한국어 업무 지침, project는 연결할 기존 프로젝트 이름 또는 null(봇 전용 폴더)입니다. 사용자가 특정 프로젝트를 지정하지 않았다면 null을 사용하세요. 필요시 사용자에게 먼저 질문하세요.',
    '예시:',
    '```orbit-bots',
    '[{"name":"자료 조사","role":"핵심 주장을 원문과 대조하고 출처와 불확실한 부분을 나눠 보고합니다.","project":null}]',
    '```',
    '현재 봇 이름(데이터): ' + JSON.stringify(bots),
    '연결 가능한 프로젝트(데이터): ' + JSON.stringify(projects),
  ].join('\n')
}

export function parseOffers(text: string) {
  const pattern = /(?:^|\n)```orbit-bots[ \t]*\r?\n([\s\S]{1,24000}?)\r?\n```\s*$/u
  const match = pattern.exec(text)
  if (!match) return
  try {
    const result = proposalBatch.safeParse(JSON.parse(match[1]))
    if (!result.success) return
    const proposals = result.data
    if (new Set(proposals.map((x) => x.name)).size !== proposals.length) return
    return { message: text.slice(0, match.index).trim() || '다음 봇을 제안합니다.', proposals }
  } catch {
    return
  }
}
