import { messageLimit, type Thread, type View } from '../../shared/model.ts'
import { forThread } from '../../shared/preferences.ts'

export type MessageFile = { name: string; text: string }

// Attachments travel as visible text in the existing message, never as local paths or tool grants.
function fenceFor(value: string) {
  let length = 3
  for (const match of value.matchAll(/`{3,}/g)) length = Math.max(length, match[0].length + 1)
  return '`'.repeat(length)
}

export function codeBlock(draft: string, start: number, end: number) {
  const selection = draft.slice(start, end)
  const fence = fenceFor(selection)
  const prefix = draft.slice(0, start) + (start && draft[start - 1] !== '\n' ? '\n' : '') + fence + '\n'
  const suffix = (selection.endsWith('\n') ? '' : '\n') + fence + (draft[end] === '\n' ? '' : '\n')
  return { value: prefix + selection + suffix + draft.slice(end), caret: prefix.length + selection.length }
}

export function composeMessage(draft: string, files: MessageFile[]) {
  if (!files.length) return draft
  const blocks = files.map(({ name, text }) => {
    const fence = fenceFor(text)
    return `첨부 파일: ${name}\n${fence}\n${text}${text.endsWith('\n') ? '' : '\n'}${fence}`
  })
  return [draft.trim(), ...blocks].filter(Boolean).join('\n\n')
}

export async function attachText(files: File[], current: MessageFile[]) {
  if (files.length + current.length > 5) throw Error('텍스트 파일은 한 번에 5개까지 첨부할 수 있습니다.')
  const result = [...current]
  for (const file of files) {
    const name = file.name.replace(/[\p{Cc}\p{Bidi_Control}]/gu, ' ')
    const invalid = `${name}: UTF-8 텍스트 파일만 첨부할 수 있습니다.`
    const tooLong = `${name}: 첨부 내용은 파일 이름을 포함해 12,000자까지 보낼 수 있습니다.`
    if (file.size > messageLimit * 3 + 3) throw Error(tooLong)
    let text: string
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
    } catch {
      throw Error(invalid)
    }
    if (
      /\p{Cc}/u.test(text.replace(/[\t\r\n]/g, '')) ||
      /^(image|audio|video)\/|^application\/(pdf|zip)$/i.test(file.type)
    )
      throw Error(invalid)
    if (!text.trim()) throw Error(`${name}: 내용이 없는 파일입니다.`)
    if (result.some((item) => item.name === name && item.text === text))
      throw Error(`${name}: 이미 첨부한 파일입니다.`)
    result.push({ name, text })
    if (composeMessage('', result).length > messageLimit) throw Error(tooLong)
  }
  return result
}

export function macControl(
  state: Pick<View, 'mode' | 'tools' | 'projects' | 'policy'>,
  thread: Thread,
  policy = forThread(state, thread),
) {
  const { native, computer, engine } = policy
  if (state.mode !== 'pi' || state.tools?.platform === 'win32' || thread.kind === 'room' || !native)
    return null
  if (computer === 'cua') return { agent: false, ready: !!state.tools?.cua && !!state.tools.cuaReady }
  if (computer === 'agent' && state.tools?.geist?.includes(engine)) return { agent: true, ready: true }
  return null
}
