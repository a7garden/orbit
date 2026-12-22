import { createInterface } from 'node:readline'
import { stdin, stdout } from 'node:process'
import { phaseLabels, type View } from '../shared/model.ts'

// A PTY view of the existing conversation. No second model session and no
// untrusted escape sequences (including clipboard controls) from messages.
export const terminalText = (text: string) => text.replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g, '')

export async function chatConsole(
  origin: string,
  thread: string,
  call: (body?: unknown) => Promise<unknown>,
) {
  const read = async () => (await call()) as View
  const first = await read()
  const target = first.threads.find((t) => t.id === thread)
  if (!target) throw Error('대화를 찾지 못했습니다.')
  const controller = new AbortController()
  const events = await fetch(origin + '/api/events', { signal: controller.signal, redirect: 'error' })
  if (!events.ok || !events.body) throw Error('알림 채널을 열 수 없습니다.')
  const rl = createInterface({ input: stdin, output: stdout, prompt: '› ' })
  const out = (line: string) => stdout.write(terminalText(line) + '\n')
  const seen = new Map<string, string>()
  const prompts = new Set<string>()
  let closed = false
  rl.on('close', () => {
    closed = true
    controller.abort()
  })
  function draw(state: View) {
    const current = state.runs.filter((r) => r.thread === thread)
    const changed = current.filter((r) => r.phase !== seen.get(r.id))
    if (!changed.length) return
    if (stdout.isTTY) {
      stdout.clearLine(0)
      stdout.cursorTo(0)
    }
    for (const row of changed) {
      const key = row.round_id ?? row.id
      if (!prompts.has(key)) {
        prompts.add(key)
        out((row.round_id ? '나' : (row.title ?? '나')) + ' › ' + row.prompt)
      }
      seen.set(row.id, row.phase)
      if (row.result) {
        out((row.speaker_name ?? target!.name) + ' › ' + row.result)
        for (const proposal of row.offers ?? [])
          out(
            '  · ' +
              proposal.name +
              ' (' +
              (proposal.project ?? '봇 전용 폴더') +
              ') · ' +
              proposal.role +
              ' · ' +
              (proposal.status === 'pending'
                ? 'orbit offers로 확인'
                : proposal.status === 'created'
                  ? '생성됨'
                  : '거절됨'),
          )
      } else out('  · ' + (row.speaker_name ? row.speaker_name + ' · ' : '') + phaseLabels[row.phase])
    }
    rl.prompt(true)
  }
  out(
    'orbit  /  ' +
      target.name +
      '   ·   ' +
      (first.mode === 'preview' ? '테스트 모델   ·   ' : '') +
      '/exit 종료',
  )
  if (target.kind === 'room')
    out(
      '참여 봇: ' +
        target.members?.map((id) => first.threads.find((t) => t.id === id)?.name).join(', ') +
        ' · @이름으로 지정, 없으면 전체',
    )
  draw(first)
  if (!seen.size) rl.prompt()
  const watch = (async () => {
    try {
      for await (const _ of events.body!) {
        if (!closed) draw(await read())
      }
    } catch {
      /* the reader is aborted on normal EOF */
    }
    if (!closed) {
      out('연결이 종료됐습니다.')
      rl.close()
    }
  })()
  for await (const line of rl) {
    const prompt = line.trim()
    if (prompt === '/exit') break
    if (prompt) {
      try {
        await call({ type: 'message.send', thread, prompt, request: crypto.randomUUID() })
      } catch (error) {
        out(error instanceof Error ? error.message : '전송 결과를 확인하세요.')
      }
    }
    rl.prompt()
  }
  rl.close()
  controller.abort()
  await watch
}
