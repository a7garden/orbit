import { z } from 'zod'
import { activate, contributions, plugins } from './plugins.ts'
import bindings from '../plugins/generated/visual.ts'
import type { VisualContract } from './visual.ts'

export const visualCatalog = contributions('visual')
const registry = activate<{ visual: VisualContract }>(plugins, bindings, ['visual'])
const contracts = visualCatalog.map(({ id }) => {
  const contract = registry.get('visual', id)
  if (contract.example.type !== id) throw Error('Visual example has the wrong type: ' + id)
  return contract
})
type UnionKeys<T> = T extends unknown ? keyof T : never
type UnionValue<T> = T extends unknown ? T[keyof T] : never
type Facets = UnionValue<typeof bindings>['visual']
export type Widget = z.infer<UnionValue<Facets>['schema']>
export type VisualId = UnionKeys<Facets>
export const widget = z.unknown().transform((value, ctx): Widget => {
  const type = typeof value === 'object' && value && 'type' in value ? value.type : null
  const found = typeof type === 'string' ? registry.find('visual', type) : undefined
  const result = found?.schema.safeParse(value)
  if (result?.success && result.data.type === type) return result.data as Widget
  ctx.addIssue({ code: 'custom', message: 'Invalid reply visual' })
  return z.NEVER
})
export function parseWidget(text: string) {
  if (text.length > 10000) return
  try {
    return widget.safeParse(JSON.parse(text)).data
  } catch {
    return
  }
}
export function visualDescription(s: Widget) {
  return registry.get('visual', s.type).describe(s)
}
export function visualSources(s: Widget) {
  return registry.get('visual', s.type).sources(s)
}
export const widgetGuide = [
  '[orbit · Intelligence UI]',
  '사용자가 시안, 목업, 비교, 선택이나 시각화를 요청하거나 대화형 답변이 특히 유용할 때만 사용하세요. 간결한 설명과 함께 orbit-ui 마크다운 코드 블록 하나에 아래 예시 중 한 형식의 JSON 객체 하나만 쓰세요. 10000자 이내. HTML, 스크립트, URL, base64는 사용하지 마세요. 단순 설명, 코드 답변, 봇 제안, 프로젝트 앱 설치와는 다릅니다.',
  '선택을 입력창에 넣을 수 있지만 사용자가 보내야 전달됩니다. 선택을 실행·승인으로 간주하지 마세요. 확인되지 않은 수치를 만들지 말고 예시·목업과 실제 결과를 구분하세요.',
  '형식: ```orbit-ui',
  JSON.stringify(contracts[0].example),
  '```',
  ...contracts.slice(1).map((c) => JSON.stringify(c.example)),
  'gallery: 서로 다른 장면은 scenes(1~8개, 고유한 label), 한 장면에서 나란히 비교할 시안은 panels(1~3개)에 넣으세요. 목업 accent는 blue, green, orange, violet, neutral 중 하나입니다. 실제 이미지가 없으면 mockup을 사용하세요. 이번 요청에 첨부된 이미지가 있으면 {"kind":"image","attachment":1,"caption":"원본","alt":"이미지 설명"}처럼 해당 [이미지 #번호]를 참조해도 됩니다. 다른 실행의 이미지는 참조할 수 없습니다.',
].join('\n')
