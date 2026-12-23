import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { InputError } from '../../server/input-error.ts'
import { operation } from '../../server/operation.ts'
import type { ServerFacet } from '../../server/thing-host.ts'
import { valueSchema, type Records } from './contract.ts'

export function recordOperations(def: Records) {
  const access = def.agentEdit ? 'edit' : 'host'
  const values = valueSchema(def)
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
  }
}
export default {
  kind: {
    records: {
      live: false,
      read: ({ items }) => items,
      listError: '작업 페이지를 만들어 열어 주세요.',
      operationsFor(def) {
        if (def.kind !== 'records') throw new InputError('항목 정의를 확인하세요.')
        return recordOperations(def)
      },
    },
  },
} satisfies ServerFacet
