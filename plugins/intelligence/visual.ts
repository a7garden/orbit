import { z } from 'zod'
import { defineVisual, visualLabel as label } from '../../shared/visual.ts'

const value = z.number().min(0).max(1e12)
const points = z.array(z.strictObject({ label, value })).min(2).max(20)
const items = z.array(z.string().trim().min(1).max(240)).min(2).max(16)
const options = z
  .array(z.strictObject({ label, summary: z.string().trim().min(1).max(600) }))
  .min(2)
  .max(6)

export default {
  visual: {
    chart: defineVisual('chart', { points, unit: z.string().max(15).default('') })(
      {
        title: '소요 시간',
        unit: '분',
        points: [
          { label: '기존', value: 25 },
          { label: '개선', value: 15 },
        ],
      },
      (s) => s.points.map((p) => p.label + ': ' + p.value + s.unit).join('\n'),
    ),
    checklist: defineVisual('checklist', { items })({ title: '확인할 일', items: ['검증', '배포'] }, (s) =>
      s.items.join('\n'),
    ),
    choice: defineVisual('choice', { items })(
      { title: '다음 선택', items: ['일정 설계', '예산 검토'] },
      (s) => s.items.join('\n'),
    ),
    compare: defineVisual('compare', { options })(
      {
        title: '대안 비교',
        options: [
          { label: 'A', summary: '특징과 장단점' },
          { label: 'B', summary: '특징과 장단점' },
        ],
      },
      (s) => s.options.map((o) => o.label + ': ' + o.summary).join('\n'),
    ),
    estimate: defineVisual('estimate', {
      unit: label,
      quantity: label,
      price: value,
      max: z.int().min(2).max(100000),
    })(
      { title: '비용 계산', unit: '원', quantity: '수량', price: 500, max: 100 },
      (s) => s.quantity + ' × ' + s.price + s.unit,
    ),
  },
}
