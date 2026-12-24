import { z } from 'zod'
import { name } from '../../shared/thing.ts'
import { pluginPackage } from './contract.ts'

// An answer proposes a local draft, never a command, permission grant or external action.
const proposal = z.strictObject({ project: name, manifest: pluginPackage })
export type AppProposal = z.infer<typeof proposal>
export function appProposal(text: string, project: string | null, main: boolean) {
  if (!text.includes('```orbit-app') || (!project && !main)) return
  const match = /(?:^|\n)```orbit-app[ \t]*\r?\n([^]*?)\r?\n```\s*$/u.exec(text)
  if (!match || match[1].length > 64000 || match[1].includes('```')) return
  try {
    const parsed = proposal.safeParse(JSON.parse(match[1]))
    if (!parsed.success) return
    const { manifest } = parsed.data
    if (
      (project && project !== parsed.data.project) ||
      manifest.version !== 1 ||
      manifest.agentEdit ||
      manifest.migration
    )
      return
    return { draft: parsed.data, message: text.slice(0, match.index).trim() }
  } catch {
    return
  }
}

export const appGuide = `[orbit · 프로젝트 앱]
"프로젝트 안에 앱/페이지/플러그인 만들기"는 Orbit의 프로젝트 앱을 뜻한다. "모양만", "미리보기" 등 후속 요청도 같은 대상이다. 독립 웹사이트 요청이 아니므로 Safari·외부 브라우저, HTML 파일, 별도 서버로 대체하지 않는다. 대상 프로젝트가 모호하면 이름을 확인한다.
새 앱은 답변에서 용도와 한계를 설명하고 끝에 아래 형식의 orbit-app 코드 블록 하나로 제안한다. 사용자가 Orbit 안에서 미리 보고 직접 추가한다. 설치·권한 변경을 셸/CLI/API로 대신하지 말고 완료했다고 말하지 않는다. 기존 앱은 중복 생성하지 말고 프로젝트의 앱 추가 → 플러그인 관리에서 수정한다. SDK는 로컬 데이터만 다룬다. 외부 서비스 연동이나 실제 공개 전환은 별도 구현·승인이 필요하며 예시 상태는 실제 상태와 구분한다.
view.blocks에는 form과 collection을 각각 한 번 포함한다. 진행률은 {"type":"progress","label":"완료","when":{"field":"done","equals":true}}처럼 실제 필드 조건을 사용한다. notice/status는 text와 tone(neutral/info/success/warning/danger), disclosure는 label과 text를 받는다.
project는 등록된 프로젝트 이름 그대로, manifest는 Orbit SDK 1 JSON. 소문자 영문으로 시작하는 고유 id, 필드 1~8개(text,number,flag,choice+options), view.layout은 list, cards 또는 table, filterBy는 flag/choice. 코드·HTML·URL 금지. 예시:
\`\`\`orbit-app
{"project":"Moonlight","manifest":{"sdk":1,"id":"checks","name":"점검 목록","version":1,"agentEdit":false,"fields":[{"key":"title","label":"제목","type":"text"},{"key":"done","label":"완료","type":"flag"}],"view":{"layout":"list","title":"title","search":true,"filterBy":"done","actions":[{"id":"finish","label":"완료 처리","field":"done","value":true}]}}}
\`\`\``
