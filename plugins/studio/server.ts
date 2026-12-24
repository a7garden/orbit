import { z } from 'zod'
import { operation } from '../../server/operation.ts'
import { InputError } from '../../server/input-error.ts'
import type { ServerFacet } from '../../server/thing-host.ts'
import { extensionOperations } from '../../server/extensions.ts'
const save = operation(
  z.object({}).catchall(z.json()),
  (_, value) => {
    if (Buffer.byteLength(JSON.stringify(value)) > 131072)
      throw new InputError('앱 데이터는 128 KiB까지 저장할 수 있습니다.')
    return [value]
  },
  {
    description: 'Replace the complete canvas JSON state (items[0]). Preserve unrelated fields.',
    access: 'edit',
  },
)
export default {
  kind: {
    canvas: { live: false, initial: () => [{}], read: ({ items }) => items, operations: { save } },
    extension: { live: false, read: ({ items }) => items, operationsFor: extensionOperations },
  },
} satisfies ServerFacet
