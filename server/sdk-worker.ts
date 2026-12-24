import {
  createAgentSession,
  DefaultResourceLoader,
  getAgentDir,
  SessionManager,
} from '@earendil-works/pi-coding-agent'
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { durableTurn } from './durable.ts'
import { clampThinkingLevel, getSupportedThinkingLevels } from '@earendil-works/pi-ai'
import { piImage } from './message-images.ts'
import { imageTag, inPromptOrder } from '../shared/message-images.ts'
import type { Job, Reply } from './local-pi.ts'
import { catalogFrom, modelUsage, sessionStats, usageReset } from './pi-catalog.ts'
import meter from './pi-meter.ts'
import { quotaInfo, type AccountUsage } from '../shared/pi.ts'

const failed = (failure: string): Reply => ({
  type: 'result',
  value: { state: 'idle', answers: [], failure },
})
async function run(job: Exclude<Job, { type: 'title' }>, preview: boolean, token: string): Promise<Reply> {
  const send = (reply: Reply) => process.send?.({ ...reply, token })
  const cwd = process.cwd()
  const agentDir = getAgentDir()
  const restricted = preview || (job.type === 'turn' && job.discussion)
  let quota: AccountUsage | undefined
  const resourceLoader = new DefaultResourceLoader({
    cwd,
    agentDir,
    noExtensions: restricted,
    noSkills: restricted,
    noPromptTemplates: restricted,
    noContextFiles: restricted || job.type === 'catalog',
    extensionFactories: [
      (pi) =>
        meter(pi, (windows) => {
          const value = quotaInfo.safeParse(windows)
          if (value.success) quota = { windows: value.data, at: Date.now() }
        }),
    ],
  })
  // Even discovery walks ancestor folders and configured packages. In restricted turns keep
  // the SDK's empty resource set, without probing the project or loading extensions.
  if (!restricted) await resourceLoader.reload()
  function manager() {
    if (job.type === 'catalog' || job.durable) return SessionManager.inMemory(cwd)
    const path = SessionManager.findById(cwd, job.id, job.dir)
    if (path) return SessionManager.open(path, job.dir, cwd)
    if (existsSync(join(job.dir, '.submitted'))) throw Error('Missing history')
    return SessionManager.create(cwd, job.dir, { id: job.id })
  }
  const { session } = await createAgentSession({
    cwd,
    agentDir,
    resourceLoader,
    sessionManager: manager(),
    noTools: restricted || job.type === 'catalog' || job.noTools ? 'all' : undefined,
  })
  try {
    if (job.type === 'turn' && job.interactive && !restricted) {
      const { askWorker } = await import('./worker-questions.ts')
      const uiContext: ReturnType<typeof session.extensionRunner.getUIContext> = {
        ...session.extensionRunner.getUIContext(),
        confirm: async (title, detail, options) =>
          (await askWorker(
            token,
            send,
            { kind: 'confirm', title, detail },
            options?.signal,
            options?.timeout,
          )) === 'yes',
        select: async (title, choices, options) =>
          (await askWorker(
            token,
            send,
            { kind: 'select', title, choices },
            options?.signal,
            options?.timeout,
          )) ?? undefined,
        input: async (title, detail, options) =>
          (await askWorker(
            token,
            send,
            { kind: 'input', title, detail },
            options?.signal,
            options?.timeout,
          )) ?? undefined,
        editor: async (title, detail) =>
          (await askWorker(token, send, { kind: 'editor', title, detail })) ?? undefined,
      }
      await session.bindExtensions({ uiContext })
    } else await session.bindExtensions({})
    const preferred = (model: { provider: string; id: string }) =>
      session.settingsManager.getModelThinkingLevel(model.provider, model.id) ??
      session.settingsManager.getDefaultThinkingLevel() ??
      'medium'
    if (job.type === 'catalog') {
      const commands = [
        ...session.promptTemplates.map((p) => ({
          source: 'prompt',
          name: p.name,
          description: p.description,
        })),
        ...resourceLoader
          .getSkills()
          .skills.map((s) => ({ source: 'skill', name: 'skill:' + s.name, description: s.description })),
      ]
      return {
        type: 'catalog',
        value: catalogFrom({
          model: session.model,
          thinkingLevel: session.thinkingLevel,
          models: (await session.modelRuntime.getAvailable()).map((model) => ({
            provider: model.provider,
            id: model.id,
            name: model.name,
            input: model.input,
            contextWindow: model.contextWindow,
            levels: getSupportedThinkingLevels(model),
            defaultThinking: clampThinkingLevel(model, preferred(model)),
          })),
          commands,
        }),
      }
    }
    if (!job.durable && job.tools && !restricted && !job.noTools) session.setActiveToolsByName(job.tools)
    const selected = preview ? 'offline/orbit-model' : job.selected
    if (selected) {
      const at = selected.indexOf('/')
      const target = session.modelRuntime.getModel(selected.slice(0, at), selected.slice(at + 1))
      if (!target) return failed('선택한 모델을 사용할 수 없습니다. 모델 목록을 새로고침하세요.')
      if (session.model?.id !== target.id || session.model.provider !== target.provider)
        await session.setModel(target)
    }
    if (!job.recover && session.model?.reasoning && job.thinking !== undefined) {
      if (job.thinking && !session.getAvailableThinkingLevels().includes(job.thinking))
        return failed('선택한 모델이 이 추론 강도를 지원하지 않습니다. 추론 설정을 변경하세요.')
      // Never write the thread override into the owner's Pi settings.
      session.setThinkingLevel(job.thinking ?? preferred(session.model), { persist: false })
    }
    if (job.images?.length && !session.model?.input.includes('image'))
      return failed('이 모델은 이미지를 읽을 수 없습니다. 이미지 입력을 지원하는 모델을 선택하세요.')
    if (job.durable) return await durableTurn(session, job, restricted || job.noTools, send, token)
    const marker = join(job.dir, '.submitted')
    if (
      !session.model ||
      session.sessionId !== job.id ||
      session.isStreaming ||
      (existsSync(marker) && !session.messages.length)
    )
      return failed('Pi 모델과 세션 파일을 확인하세요.')
    const model = session.model.provider + '/' + session.model.id
    if (selected && model !== selected) return failed('선택한 모델을 사용할 수 없습니다.')
    let answer = ''
    let error = false
    let reset: number | undefined
    let settled = false
    let aborted = false
    session.subscribe((event) => {
      if (event.type === 'message_start' && event.message.role === 'assistant')
        send({ type: 'progress', event: { type: event.type, message: { role: 'assistant' } } })
      if (event.type === 'message_update' && event.assistantMessageEvent.type === 'text_delta')
        send({
          type: 'progress',
          event: {
            type: event.type,
            assistantMessageEvent: { type: 'text_delta', delta: event.assistantMessageEvent.delta },
          },
        })
      if (event.type === 'tool_execution_start' || event.type === 'tool_execution_end')
        send({
          type: 'progress',
          event: {
            type: event.type,
            toolName: event.toolName,
            toolCallId: event.toolCallId,
            isError: event.type === 'tool_execution_end' && event.isError,
          },
        })
      if (event.type === 'message_end' && event.message.role === 'assistant') {
        const m = event.message
        error = m.stopReason === 'error' || m.stopReason === 'aborted'
        reset =
          m.stopReason === 'error' && model.startsWith('openai-codex/')
            ? usageReset(m.errorMessage, quota?.windows ?? [])
            : undefined
        answer = m.content
          .filter((c) => c.type === 'text')
          .map((c) => c.text)
          .join('\n')
          .trim()
      }
      if (event.type === 'agent_settled') {
        settled = true
        aborted = event.aborted
      }
    })
    process.once('SIGTERM', () => {
      void session.abort()
    })
    if (!existsSync(marker)) writeFileSync(marker, '', { flag: 'wx', mode: 0o600 })
    send({ type: 'ready' })
    let handled = false
    // The legacy SDK appends all images to the text; label the order explicitly.
    const attachments = inPromptOrder(job.text, job.images ?? [], job.imageStart)
    const order = attachments.map(({ slot }) => imageTag(slot)).join(', ')
    await session.prompt(order ? job.text + '\n\n첨부 이미지 순서: ' + order : job.text, {
      images: attachments.length ? attachments.map(piImage) : undefined,
      preflightResult: (result) => {
        handled = result === 'handled'
      },
    })
    if (handled) return failed('Pi가 요청을 받지 않았습니다. Pi 설정과 확장 기능을 확인하세요.')
    await session.waitForIdle()
    const entries = session.sessionManager.getEntries()
    const charges: [string, import('./pi-catalog.ts').Counts][] = []
    for (const entry of entries) {
      const item = entry.type === 'message' ? entry.message : entry
      if ('usage' in item && item.usage) {
        const key = 'provider' in item && 'model' in item ? item.provider + '/' + item.model : 'unknown'
        charges.push([key, item.usage])
      }
    }
    const stats = sessionStats(model, session.getSessionStats(), modelUsage(charges, true))
    if (!settled) return { type: 'result', value: { state: 'idle', answers: [] } }
    if (error || aborted) {
      const failure =
        !aborted && reset
          ? 'Pi 사용 한도에 도달했습니다. ' +
            new Date(reset).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) +
            ' (한국 시간) 이후에 다시 시도하세요.'
          : 'Pi 실행이 종료됐습니다. 로그인, 사용 한도 및 작업 상태를 확인하세요.'
      return {
        type: 'result',
        value: { state: 'idle', answers: [], failure, quota, stats, reset: aborted ? undefined : reset },
      }
    }
    return {
      type: 'result',
      value: {
        state: 'idle',
        answers: answer ? [{ requestId: job.requestId, text: answer }] : [],
        quota,
        stats,
      },
    }
  } finally {
    session.dispose()
    await session.modelRuntime.dispose()
  }
}

process.once('disconnect', () => process.exit(1))
let busy = false
let owner: string | undefined
const initialCwd = process.cwd()
process.on('message', async ({ job, preview, token }: { job?: Job; preview: boolean; token: string }) => {
  if (!job) return // page-tool responses have their own request listener
  if (
    busy ||
    process.cwd() !== initialCwd ||
    (owner && (job.type !== 'turn' || !job.durable || job.id !== owner))
  )
    process.exit(1)
  busy = true
  const reusable = job.type === 'turn' && job.durable
  if (reusable) owner = job.id
  try {
    const reply: Reply =
      job.type === 'title'
        ? {
            type: 'title',
            value: await (await import('./title-model.ts')).generateTitle(job.model, job.prompt),
          }
        : await run(job, preview, token)
    // All per-turn SDK and Harness resources have been released before signalling completion.
    if (reusable) {
      busy = false
      process.send!({ ...reply, token })
    } else process.send!({ ...reply, token }, () => process.exit(0))
  } catch {
    // Never emit SDK errors containing provider details or prompt text.
    process.exit(1)
  }
})
