import { parseWidget, type Widget } from '../../shared/intelligence.ts'
import { parseDraft } from '../../web/markdown-stream.ts'

export type ArtifactBlock = { language: string; text: string; widget?: Widget }

// Only materialized top-level blocks, like the reply renderer. Never run HTML or scripts.
export function artifactBlocks(source: string): ArtifactBlock[] {
  if (source.length > 150000 || !/(?:```|~~~)/.test(source)) return []
  const blocks: ArtifactBlock[] = []
  try {
    for (const token of parseDraft(source).tokens) {
      if (token.type !== 'code' || !token.text.trim() || !/^ {0,3}(?:```|~~~)/.test(token.raw)) continue
      const language = token.lang?.split(/\s/)[0] || ''
      if (language === 'orbit-ui') {
        const widget = parseWidget(token.text)
        if (widget) blocks.push({ language, text: token.text, widget })
      } else if (!language.startsWith('orbit-')) {
        blocks.push({ language, text: token.text })
      }
    }
  } catch {
    return []
  }
  return blocks
}
