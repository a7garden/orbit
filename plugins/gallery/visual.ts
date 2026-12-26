import { z } from 'zod'
import { defineVisual, visualFile, visualLabel as label } from '../../shared/visual.ts'

const image = { kind: z.literal('image'), caption: label, alt: z.string().trim().min(1).max(240) }
const panel = z.union([
  z.strictObject({ ...image, file: visualFile }),
  z.strictObject({ ...image, attachment: z.int().min(1).max(999) }),
  z.strictObject({
    kind: z.literal('mockup'),
    caption: label,
    layout: z.enum(['phone', 'desktop', 'card']).default('phone'),
    accent: z.enum(['blue', 'green', 'orange', 'violet', 'neutral']).default('blue'),
    eyebrow: label.optional(),
    heading: label,
    detail: z.string().trim().min(1).max(180).optional(),
    rows: z
      .array(z.strictObject({ label, value: label.optional(), checked: z.boolean().optional() }))
      .max(6)
      .default([]),
    action: label.optional(),
  }),
])
const scenes = z
  .array(
    z.strictObject({
      label,
      summary: z.string().trim().min(1).max(400).optional(),
      panels: z.array(panel).min(1).max(3),
    }),
  )
  .min(1)
  .max(8)
  .refine(
    (list) =>
      new Set(list.map((s) => s.label)).size === list.length &&
      list.flatMap((s) => s.panels).filter((p) => p.kind === 'image').length <= 8,
  )

export default {
  visual: {
    gallery: defineVisual('gallery', { scenes })(
      {
        title: '화면 시안',
        scenes: [
          {
            label: '받은함',
            summary: '중요한 일을 먼저 보여 줍니다.',
            panels: [
              {
                kind: 'mockup',
                layout: 'phone',
                caption: '모바일',
                eyebrow: '오늘',
                heading: '받은함',
                rows: [
                  { label: '일정 검토', checked: true },
                  { label: '회의 준비', checked: false },
                ],
                action: '추가',
              },
              {
                kind: 'mockup',
                layout: 'desktop',
                caption: '데스크톱',
                accent: 'green',
                heading: '받은함',
                detail: '오늘의 업무',
                rows: [{ label: '일정 검토', value: '완료' }],
              },
            ],
          },
          {
            label: '간단히',
            panels: [
              {
                kind: 'mockup',
                layout: 'card',
                caption: '요약',
                heading: '오늘의 업무',
                detail: '회의 준비',
              },
            ],
          },
        ],
      },
      (s) =>
        s.scenes
          .map((scene) =>
            [
              scene.label,
              scene.summary,
              ...scene.panels.map(
                (p) =>
                  p.caption +
                  ' · ' +
                  (p.kind === 'image'
                    ? p.alt
                    : [
                        p.heading,
                        p.detail,
                        ...p.rows.map((r) => [r.label, r.value].filter(Boolean).join(' ')),
                        p.action,
                      ]
                        .filter(Boolean)
                        .join(' / ')),
              ),
            ]
              .filter(Boolean)
              .join('\n'),
          )
          .join('\n\n'),
      (s) =>
        s.scenes.flatMap((scene) =>
          scene.panels
            .filter((p) => p.kind === 'image')
            .map((p) => ('file' in p ? { file: p.file } : { attachment: p.attachment })),
        ),
    ),
  },
}
