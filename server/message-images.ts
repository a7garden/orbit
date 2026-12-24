import { readFile } from 'node:fs/promises'
import { compileImages, openImageJob } from '@earendil-works/pi-images'
import { imageSide, imageTag, inPromptOrder, type MessageImage } from '../shared/message-images.ts'
import { InputError } from './input-error.ts'

let decoder: Promise<WebAssembly.Module> | undefined
export async function checkImages(images: MessageImage[]) {
  decoder ??= readFile(new URL(import.meta.resolve('@earendil-works/pi-images/pi-images.wasm'))).then(
    (bytes) => compileImages(new Uint8Array(bytes)),
  )
  const job = await openImageJob(await decoder)
  try {
    for (const { data } of images) {
      const png = Buffer.from(data, 'base64')
      if (
        png.toString('hex', 0, 16) !== '89504e470d0a1a0a0000000d49484452' ||
        png.readUInt32BE(16) > imageSide ||
        png.readUInt32BE(20) > imageSide ||
        !job.check(png)
      )
        throw new InputError('첨부 이미지를 확인할 수 없습니다. 다른 이미지를 선택하세요.')
    }
  } finally {
    job.close()
  }
}

export function piImage({ data }: MessageImage) {
  return { type: 'image' as const, data, mimeType: 'image/png' }
}

// Durable takes mixed content. Keep the image next to its reference, not at the end of the turn.
export function turnContent(text: string, images?: MessageImage[], start = 0) {
  if (!images?.length) return text
  const ordered = inPromptOrder(text, images, start)
  if (ordered.length !== images.length) throw new InputError('첨부 이미지의 위치를 확인하세요.')
  const blocks: ({ type: 'text'; text: string } | ReturnType<typeof piImage>)[] = []
  let offset = 0
  for (const image of ordered) {
    const tag = imageTag(image.slot)
    const end = text.indexOf(tag, Math.max(start, offset)) + tag.length
    blocks.push({ type: 'text', text: text.slice(offset, end) }, piImage(image))
    offset = end
  }
  if (offset < text.length) blocks.push({ type: 'text', text: text.slice(offset) })
  return blocks
}
