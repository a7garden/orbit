import { matches, valuesFor } from './values.ts'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { InputError } from '../../server/input-error.ts'
import { operation, type Operation } from '../../server/operation.ts'
import type { ServerFacet } from '../../server/thing-host.ts'
import { valueSchema, type Records } from './contract.ts'

export function recordOperations(def: Records) {
  const access = def.agentEdit ? 'edit' : 'host'
  const values = valueSchema(def)
  const shortcuts: Record<string, Operation> = {}
  for (const action of def.view?.actions ?? []) {
    const { field, value } = action
    shortcuts[action.id] = operation(
      z.strictObject({ id: z.string().uuid() }),
      (items, { id }) => {
        const row = items.find((item) => item.id === id)
        if (!row) throw new InputError('항목을 찾을 수 없습니다.')
        if (!matches(row, action.when)) throw new InputError('이 항목은 작업 조건에 맞지 않습니다.')
        row[field] = value
        return items
      },
      { description: 'Set ' + field + ' to ' + JSON.stringify(value) + ' on one record by UUID.', access },
    )
  }
  return {
    add: operation(
      values,
      (items, input) => {
        if (items.length >= 500) throw new InputError('한 페이지에는 항목을 500개까지 추가할 수 있습니다.')
        return [...items, { id: randomUUID(), ...input }]
      },
      { description: 'Add a record with all fields.', access },
    ),
    update: operation(
      z.strictObject({ id: z.string().uuid(), values }),
      (items, { id, values }) => {
        const i = items.findIndex((row) => row.id === id)
        if (i < 0) throw new InputError('항목을 찾을 수 없습니다.')
        items[i] = { id, ...values }
        return items
      },
      { description: 'Replace all fields of an existing record by id.', access },
    ),
    ...shortcuts,
  }
}
export default {
  kind: {
    records: {
      live: false,
      read: ({ items }, def) => (def.kind === 'records' ? valuesFor(def, items) : items),
      listError: '작업 페이지를 만들어 열어 주세요.',
      operationsFor(def) {
        if (def.kind !== 'records') throw new InputError('항목 정의를 확인하세요.')
        return recordOperations(def)
      },
    },
  },
} satisfies ServerFacet
