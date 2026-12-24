import {
  imageCount,
  imageDataLimit,
  imageSide,
  imageTag,
  type MessageImage,
} from '../../shared/message-images.ts'
import { messageLimit } from '../../shared/model.ts'

export type Photo = { slot: number; file: File }

export function insertPhotos(text: string, existing: Photo[], files: File[], start: number, end: number) {
  // A reference is a single item even though the textarea stores its readable label.
  for (const { slot } of existing) {
    const tag = imageTag(slot)
    const left = text.lastIndexOf(tag, start)
    const right = text.lastIndexOf(tag, end)
    if (left >= 0 && start > left && start < left + tag.length) {
      start = start === end ? left + tag.length : left
    }
    if (right >= 0 && end > right && end < right + tag.length) end = right + tag.length
  }
  const before = text.slice(0, start)
  const after = text.slice(end)
  const photos = existing.filter(({ slot }) => (before + after).includes(imageTag(slot)))
  if (photos.length + files.length > imageCount)
    throw Error('이미지는 메시지당 ' + imageCount + '장까지 첨부할 수 있습니다.')
  let slot = Math.max(0, ...photos.map((p) => p.slot)) + 1
  const markers: string[] = []
  for (const file of files) {
    if (!/^image\/(png|jpeg|webp)$/i.test(file.type)) throw Error('PNG, JPEG, WebP 이미지를 선택하세요.')
    if (!file.size || file.size > 20 * 1024 * 1024) throw Error('이미지 한 장의 크기는 20MB 이하여야 합니다.')
    if (slot > 999) slot = 1
    while (text.includes(imageTag(slot)) || photos.some((p) => p.slot === slot)) slot++
    if (slot > 999) throw Error('사용할 수 있는 이미지 번호가 없습니다.')
    photos.push({ slot, file })
    markers.push(imageTag(slot++))
  }
  const insert = markers.join(' ')
  const value = before + insert + after
  if (value.length > messageLimit) throw Error('이미지를 추가하려면 메시지를 줄여 주세요.')
  return { photos, value, caret: before.length + insert.length }
}

export function removePhoto(text: string, slot: number, caret: number) {
  const tag = imageTag(slot)
  const value = text.replaceAll(tag, '')
  const index = text.lastIndexOf(tag, caret)
  const at = index >= 0 && caret < index + tag.length ? index : caret
  const before = text.slice(0, at).replaceAll(tag, '')
  return { value, caret: Math.min(before.length, value.length) }
}

export function photoAtKey(text: string, photos: Photo[], caret: number, key: string) {
  if (key !== 'Backspace' && key !== 'Delete') return
  const position = key === 'Backspace' ? caret - 1 : caret
  return photos.find(({ slot }) => {
    const tag = imageTag(slot)
    const i = text.lastIndexOf(tag, position)
    return i >= 0 && position >= i && position < i + tag.length
  })
}

// Re-encode pixels in the client before sending, stripping filenames, paths and EXIF.
export async function encodePhoto({ slot, file }: Photo): Promise<MessageImage> {
  const image = new Image()
  const url = URL.createObjectURL(file)
  try {
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx || !image.naturalWidth || !image.naturalHeight) throw Error()
    let scale = Math.min(1, imageSide / Math.max(image.naturalWidth, image.naturalHeight))
    for (let pass = 0; pass < 5; pass++) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      const data = canvas.toDataURL('image/png').split(',')[1]
      if (data && data.length <= imageDataLimit) return { slot, data }
      scale *= 0.72
    }
    throw Error()
  } catch {
    throw Error('이미지 #' + slot + '을 읽지 못했습니다. 다른 이미지를 선택하세요.')
  } finally {
    URL.revokeObjectURL(url)
  }
}
