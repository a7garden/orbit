import { readFile } from 'node:fs/promises'
import { compileImages, openImageJob } from '@earendil-works/pi-images'
import { marked } from 'marked'
import { parseWidget, visualSources } from '../shared/intelligence.ts'
import { visualFile, type VisualSource } from '../shared/visual.ts'
import { bounded } from './bounded-file.ts'

export function declaredImages(text: string): VisualSource[] {
  if (!text.includes('orbit-ui') || text.length > 150000) return []
  try {
    const sources: VisualSource[] = []
    for (const token of marked.lexer(text)) {
      if (token.type !== 'code' || token.lang !== 'orbit-ui') continue
      const widget = parseWidget(token.text)
      if (widget) sources.push(...visualSources(widget))
      if (sources.length > 8) return []
    }
    return sources
  } catch {
    return []
  }
}

export function imageGuide(id: string) {
  return (
    '실제 이미지가 필요한 경우에만 이번 작업 폴더의 .orbit-visuals/' +
    id +
    '/ 안에 직접 만든 PNG, JPEG, WebP 파일을 두세요. 링크나 기존 파일 경로를 사용하지 마세요. gallery의 panels 안에서 {"kind":"image","file":"preview.png","caption":"결과","alt":"이미지 설명"}처럼 영문·숫자로 시작하는 파일명만 참조합니다. 파일명에는 영문, 숫자, -와 _만 허용됩니다. 이미지 최대 8개, 입력은 각각 8 MiB, 합계 16 MiB 이하입니다.'
  )
}

let decoder: Promise<WebAssembly.Module> | undefined
async function normalize(bytes: Buffer) {
  decoder ??= readFile(new URL(import.meta.resolve('@earendil-works/pi-images/pi-images.wasm'))).then(
    (data) => compileImages(new Uint8Array(data)),
  )
  const job = await openImageJob(await decoder)
  try {
    if (!job.fit(bytes, 1800, 1800, 1)) return
    const png = job.png()
    if (png && png.length <= 3 * 1024 * 1024) return Buffer.from(png)
  } finally {
    job.close()
  }
}

// Only read named rasters during finalization. Never resolve a path during
// playback. Bad/missing assets must not invalidate the text or the other images.
export async function captureVisuals(root: string, id: string, sources: VisualSource[]) {
  const result = new Map<string, Uint8Array>()
  if (!/^[0-9a-f-]{36}$/i.test(id) || sources.length > 8) return result
  let input = 16 * 1024 * 1024,
    output = 8 * 1024 * 1024
  const files = new Set(sources.flatMap((s) => ('file' in s ? [s.file] : [])))
  for (const file of files) {
    try {
      if (!input || !output) break
      if (!visualFile.safeParse(file).success) continue
      const bytes = await bounded(root, '.orbit-visuals/' + id + '/' + file, Math.min(8 * 1024 * 1024, input))
      if (!bytes) continue
      input -= bytes.length
      if (!(
        bytes.toString('hex', 0, 8) === '89504e470d0a1a0a' ||
        bytes.toString('hex', 0, 3) === 'ffd8ff' ||
        (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP')
      ))
        continue
      const png = await normalize(bytes)
      if (!png || png.length > output) continue
      result.set(file, png)
      output -= png.length
    } catch {
      /* not an image or no longer available */
    }
  }
  return result
}
