import { z } from 'zod'
const label = z.string().trim().min(1).max(90)
const value = z.number().min(0).max(1e12)
const points = z.array(z.strictObject({ label, value })).min(2).max(20)
const items = z.array(z.string().trim().min(1).max(240)).min(2).max(16)
export const widget = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('chart'), title: label, unit: z.string().max(15).default(''), points }),
  z.strictObject({ type: z.literal('checklist'), title: label, items }),
  z.strictObject({ type: z.literal('choice'), title: label, items }),
  z.strictObject({
    type: z.literal('compare'),
    title: label,
    options: z
      .array(z.strictObject({ label, summary: z.string().trim().min(1).max(600) }))
      .min(2)
      .max(6),
  }),
  z.strictObject({
    type: z.literal('estimate'),
    title: label,
    unit: label,
    quantity: label,
    price: value,
    max: z.number().int().min(2).max(100000),
  }),
])
export type Widget = z.infer<typeof widget>
export function parseWidget(text: string) {
  if (text.length > 10000) return
  try {
    const result = widget.safeParse(JSON.parse(text))
    if (result.success) return result.data
  } catch {
    return
  }
}
export const widgetGuide = [
  '[orbit · Intelligence UI]',
  '요청에 대화형 시각화가 특히 유용하거나 사용자가 요청한 경우만, 짧은 설명 아래에 orbit-ui 언어의 마크다운 코드 블록 1개를 붙이세요. 단순 설명, 코드 답변, 봇 제안에는 사용하지 마세요. HTML이나 스크립트가 아닌 JSON 한 객체만 허용됩니다.',
  '예시 형식 중 하나를 고르세요. 배열 항목은 2~16개, 값은 음이 아닌 숫자입니다. 확인되지 않은 수치는 만들지 마세요.',
  '```orbit-ui',
  '{"type":"chart","title":"소요 시간","unit":"분","points":[{"label":"기존","value":25},{"label":"개선","value":15}]}',
  '```',
  '{"type":"checklist","title":"확인할 일","items":["검증","배포"]}',
  '{"type":"choice","title":"다음 선택","items":["일정 설계","예산 검토"]}',
  '{"type":"compare","title":"대안 비교","options":[{"label":"A","summary":"특징과 장단점"},{"label":"B","summary":"특징과 장단점"}]}',
  '{"type":"estimate","title":"비용 계산","unit":"원","quantity":"수량","price":500,"max":100}',
].join('\n')
