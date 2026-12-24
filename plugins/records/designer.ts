import type { PluginPackage, Records, RecordView } from './contract.ts'
import type { ThingItems } from '../../shared/thing.ts'

export type Column = {
  key: string
  label: string
  type: 'text' | 'number' | 'choice' | 'flag'
  choices?: string
}
export type Design = {
  id: string
  name: string
  columns: Column[]
  layout: RecordView['layout']
  group: string
  total: string
}
export const starters: Design[] = [
  {
    id: 'tasks',
    name: '작업 관리',
    layout: 'cards',
    group: 'status',
    total: '',
    columns: [
      { key: 'title', label: '작업', type: 'text' },
      { key: 'status', label: '상태', type: 'choice', choices: '대기, 진행 중, 완료' },
      { key: 'owner', label: '담당자', type: 'text' },
    ],
  },
  {
    id: 'expenses',
    name: '지출 내역',
    layout: 'table',
    group: '',
    total: 'amount',
    columns: [
      { key: 'title', label: '항목', type: 'text' },
      { key: 'category', label: '분류', type: 'choice', choices: '교통, 식비, 기타' },
      { key: 'amount', label: '금액', type: 'number' },
    ],
  },
  {
    id: 'checks',
    name: '체크리스트',
    layout: 'list',
    group: '',
    total: '',
    columns: [
      { key: 'title', label: '확인 항목', type: 'text' },
      { key: 'done', label: '완료', type: 'flag' },
    ],
  },
]

export function manifestFor({ id, name, columns, layout, group, total }: Design): PluginPackage {
  const fields = columns.map(({ key, label, type, choices }) =>
    type === 'choice'
      ? { key, label, type, options: (choices ?? '').split(',').map((s) => s.trim()) }
      : { key, label, type },
  )
  const categories = fields.filter((f) => f.type === 'flag' || f.type === 'choice')
  const groupBy = categories.find((f) => f.key === group)?.key
  const amount = fields.find((f) => f.type === 'number' && f.key === total)
  return {
    sdk: 1,
    version: 1,
    id,
    name,
    fields,
    agentEdit: false,
    view: {
      layout,
      title: fields[0].key,
      search: true,
      filterBy: groupBy ?? categories[0]?.key,
      groupBy,
      blocks: amount
        ? [
            { type: 'metric', op: 'sum', label: amount.label.slice(0, 69) + ' 합계', field: amount.key },
            { type: 'form' },
            { type: 'collection' },
          ]
        : undefined,
    },
  }
}

// Synthetic rows never enter the manifest or an installation command.
export function examples(fields: Records['fields']): ThingItems {
  if (fields.some((f) => f.type === 'reference')) return []
  return [1, 2, 3].map((n) => ({
    id: crypto.randomUUID(),
    ...Object.fromEntries(
      fields.map((f) => [
        f.key,
        f.type === 'number'
          ? n * 1200
          : f.type === 'choice'
            ? f.options[(n - 1) % f.options.length]
            : f.type === 'flag'
              ? n === 2
              : `${f.label} ${n}`,
      ]),
    ),
  }))
}
