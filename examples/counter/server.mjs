export default function ({ z, register, handle }) {
  handle('remaining', z.int().positive(), async (target, rows) => Math.max(0, target - (rows[0]?.count ?? 0)))
  register(
    'increment',
    '횟수를 1~10만큼 늘립니다.',
    z.strictObject({ by: z.int().min(1).max(10) }),
    (rows, { by }, values) => {
      const count = (rows[0]?.count ?? 0) + by
      values.set('peak', Math.max(count, values.get('peak') ?? 0))
      return [{ count, peak: values.get('peak') }]
    },
    true,
  )
  // Without the fifth argument this action is unavailable to agents.
  register('reset', '현재 횟수를 초기화합니다.', z.null(), (_, __, values) => [
    { count: 0, peak: values.get('peak') ?? 0 },
  ])
}
