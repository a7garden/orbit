import { z } from 'zod'

// A visual is data in a reply, never a project app, an HTML document or a command.
// Both the agent's example and the final answer pass through the exact same schema.
export const visualLabel = z.string().trim().min(1).max(90)
export const visualFile = z
  .string()
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,69}\.(png|jpe?g|webp)$/i)
  .refine((name) => !/^(con|prn|aux|nul|com\d|lpt\d)\./i.test(name))

export type VisualContract = {
  schema: z.ZodType<{ type: string; title: string }>
  example: { type: string; title: string }
  describe: (value: unknown) => string
  sources: (value: unknown) => VisualSource[]
}

export function defineVisual<const T extends string, const Fields extends z.ZodRawShape>(
  type: T,
  fields: Fields,
) {
  const schema = z.strictObject({ ...fields, type: z.literal(type), title: visualLabel })
  type Data = z.output<typeof schema>
  return (
    example: Omit<z.input<typeof schema>, 'type'>,
    describe: (data: Data) => string,
    sources?: (data: Data) => VisualSource[],
  ) => ({
    schema,
    example: schema.parse({ ...example, type }),
    describe: (value: unknown) => describe(schema.parse(value)),
    sources: (value: unknown) => sources?.(schema.parse(value)) ?? [],
  })
}
export const visualRequest = z.strictObject({
  run: z.uuid(),
  source: z.union([
    z.strictObject({ file: visualFile }),
    z.strictObject({ attachment: z.int().min(1).max(999) }),
  ]),
})
export type VisualSource = z.infer<typeof visualRequest>['source']
