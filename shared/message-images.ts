import { z } from 'zod'

export const imageCount = 4
export const imageSide = 1800
export const imageDataLimit = 2 * 1024 * 1024
export const imageTag = (slot: number) => '[이미지 #' + slot + ']'

export const messageImages = z
  .array(
    z.strictObject({
      slot: z.int().min(1).max(999),
      data: z.base64().min(44).max(imageDataLimit),
    }),
  )
  .min(1)
  .max(imageCount)
  .refine((items) => new Set(items.map((item) => item.slot)).size === items.length)
export type MessageImage = z.infer<typeof messageImages>[number]

// Slot numbers remain stable when a user inserts an image before another or removes a thumbnail.
export function inPromptOrder<T extends { slot: number }>(text: string, images: T[], start = 0) {
  return images
    .filter((image) => text.includes(imageTag(image.slot), start))
    .sort((a, b) => text.indexOf(imageTag(a.slot), start) - text.indexOf(imageTag(b.slot), start))
}
