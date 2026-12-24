import { enabledTools } from '../shared/plugins.ts'
import { askWorker, toolQuestion } from './worker-questions.ts'
import { installAgentTools } from './agent-host.ts'
import { BACKGROUND_CONTEXT as ctx } from '@earendil-works/chord/context'
import {
  AssistantEntry,
  createRegistry,
  Harness,
  LiveDoc,
  ToolResultEntry,
  type LiveState,
} from '@earendil-works/pi-durable'
import { openNodeSqliteStorage } from '@earendil-works/pi-durable/storage/sqlite/node'
import { NodeExecutionEnv } from '@earendil-works/pi-durable/env/node'
import type { AgentSession } from '@earendil-works/pi-coding-agent'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { quotaInfo, type AccountUsage } from '../shared/pi.ts'
import { usageMeter } from './pi-meter.ts'
import { modelUsage, sessionStats, usageReset } from './pi-catalog.ts'
import { turnContent } from './message-images.ts'
import type { Job, Reply } from './local-pi.ts'

type Turn = Extract<Job, { type: 'turn' }>
const uncertain: Reply = { type: 'result', value: { state: 'idle', answers: [] } }

// The SDK supplies Pi's configured providers and prompt resources, never the turn loop.
export async function durableTurn(
  session: AgentSession,
  job: Turn,
  restricted: boolean,
  send: (reply: Reply) => void,
  token: string,
): Promise<Reply> {
  const file = join(job.dir, 'conversation.sqlite')
  const marker = join(job.dir, '.submitted')
  if (job.recover && !existsSync(marker)) return uncertain
  if (existsSync(marker) && !existsSync(file)) throw Error('Missing Durable history')
  const models = session.modelRuntime
  let quota: AccountUsage | undefined
  const meter = usageMeter((windows) => {
    const safe = quotaInfo.safeParse(windows)
    if (safe.success) quota = { windows: safe.data, at: Date.now() }
  })
  const stream = models.streamSimple.bind(models)
  models.streamSimple = (model, context, options) =>
    stream(
      model,
      context,
      model.provider !== 'openai-codex'
        ? options
        : {
            ...options,
            onResponse: (response, m) => {
              meter.response(response.headers)
              return options?.onResponse?.(response, m)
            },
            onProviderStreamEvent: (data, m) => {
              meter.stream(data)
              return options?.onProviderStreamEvent?.(data, m)
            },
          },
    )
  const registry = createRegistry()
  const allowed = enabledTools(restricted, job.tools)
  if (!restricted)
    installAgentTools(
      registry,
      [...allowed, ...(job.pageTools ?? []), ...(job.connector ? ['orbit_mcp'] : [])],
      send,
      token,
      job.confirmTools
        ? async (name, input) =>
            !!job.interactive && (await askWorker(token, send, toolQuestion(name, input))) === 'yes'
        : undefined,
    )
  const cwd = process.cwd()
  const harness = await Harness.open(
    await openNodeSqliteStorage(file),
    {
      models,
      registry,
      identity: { client: 'orbit' },
      env: () => new NodeExecutionEnv({ cwd }),
    },
    ctx,
  )
  const pause = () => {
    void harness.close(ctx).finally(() => process.exit(0))
  }
  let cancel: (() => void) | undefined
  try {
    const root = await harness.root(ctx)
    session.setActiveToolsByName(allowed)
    const identity = JSON.stringify({ id: root.id, cwd, restricted })
    if (existsSync(marker)) {
      if (readFileSync(marker, 'utf8') !== identity) throw Error('Conversation identity changed')
    } else writeFileSync(marker, identity, { mode: 0o600, flag: 'wx' })
    // A quota continuation is a distinct submission. Recovery never constructs a replacement input.
    const key = job.requestId + ':' + job.attempt
    const existing = await harness.commit((tx) => tx.submissionByRequest(root.id, key), ctx)
    if (job.recover && !existing) return uncertain
    if (!existing) {
      if (!session.model) throw Error('No configured model')
      await root.configure(
        {
          model: { provider: session.model.provider, modelId: session.model.id },
          thinkingLevel: session.thinkingLevel,
          cwd,
          instructions: session.systemPrompt,
        },
        ctx,
      )
    }
    const agent = await root.agent(ctx)
    if (!agent.model) throw Error('No persisted model')
    const { provider, modelId } = agent.model
    const model = provider + '/' + modelId
    const progress = (event: Extract<Reply, { type: 'progress' }>['event']) =>
      send({ type: 'progress', event })
    const active = new Set<string>()
    const settled = new Set<string>()
    let partial = ''
    function render(value: string) {
      if (value === partial) return
      if (!value.startsWith(partial)) {
        progress({ type: 'message_start', message: { role: 'assistant' } })
        partial = ''
      }
      if (value)
        progress({
          type: 'message_update',
          assistantMessageEvent: { type: 'text_delta', delta: value.slice(partial.length) },
        })
      partial = value
    }
    const watch = await root.watch(ctx)
    watch.start(async (call) => {
      if (call.kind !== 'value') return
      const live = call.value.docs['pi.live'] as LiveState | undefined
      const slots = live?.tools ?? []
      for (const id of settled) if (!slots.some((t) => t.callId === id)) settled.delete(id)
      for (const id of active) {
        if (slots.some((t) => t.callId === id)) continue
        active.delete(id)
        progress({ type: 'tool_execution_end', toolCallId: id })
      }
      for (const { callId, name, status, unoffered, entry } of slots) {
        if (status === 'pending' || settled.has(callId)) continue
        // A fast call can already be done in the first observed revision.
        if (!active.has(callId)) {
          active.add(callId)
          progress({ type: 'tool_execution_start', toolCallId: callId, toolName: name })
        }
        if (status === 'done') {
          active.delete(callId)
          settled.add(callId)
          // Publish only the outcome bit, never the tool's model content.
          const failed =
            entry &&
            (await root
              .commit(async (tx) => {
                const result = (await tx.entry(ToolResultEntry, entry))?.model?.[0]
                return result?.role === 'toolResult' && result.isError
              }, ctx)
              .catch(() => false))
          progress({
            type: 'tool_execution_end',
            toolCallId: callId,
            isError: !!unoffered || !!failed,
            interrupted: !entry && !unoffered,
          })
        }
      }
      const message = live?.generation?.message
      if (message)
        render(
          message.content
            .filter((c) => c.type === 'text')
            .map((c) => c.text)
            .join('\n'),
        )
    })
    process.once('SIGINT', pause)
    send({ type: 'ready' })
    let content = job.text
    if (!existing && !restricted && content.startsWith('/')) {
      // Use the public SDK queue for template/skill expansion only. Never run its model loop.
      await session.followUp(content)
      const expanded = session.clearQueue().followUp
      if (expanded.length !== 1) throw Error('Command not expanded')
      content = expanded[0]
    }
    const submission = existing
      ? await harness.submission(existing.id, ctx)
      : await root.submit(
          {
            type: 'input',
            requestId: key,
            content: turnContent(content, job.images, job.imageStart),
            whenBusy: 'reject',
          },
          ctx,
        )
    if (!submission) return uncertain
    cancel = () => {
      void submission.abort(ctx).then((status) => (status === 'already_placed' ? root.abort(ctx) : undefined))
    }
    process.once('SIGTERM', cancel)
    const result = await submission.wait(ctx)
    await watch.stop()
    const usage = await harness.usage(ctx)
    const breakdown = modelUsage(Object.entries(usage.models))
    const tokens = Object.values(usage.models).reduce(
      (sum, m) => ({
        total: sum.total + m.totalTokens,
        input: sum.input + m.input,
        output: sum.output + m.output,
      }),
      { total: 0, input: 0, output: 0 },
    )
    const capacity = models.getModel(provider, modelId)?.contextWindow
    if (result.status !== 'done' || result.type !== 'input') {
      const failure = (await harness.snapshot(LiveDoc, root.id, ctx))?.runFailure
      const reset =
        provider === 'openai-codex' && failure?.reason === 'model_error'
          ? usageReset(failure.detail, quota?.windows ?? [])
          : undefined
      const stats = sessionStats(model, { tokens, contextUsage: { contextWindow: capacity } }, breakdown)
      return {
        type: 'result',
        value: {
          state: 'idle',
          answers: [],
          quota,
          stats,
          reset,
          failure: reset
            ? 'Pi 사용 한도에 도달했습니다.'
            : '작업을 완료하지 못했습니다. 모델 설정과 실행 기록을 확인하세요.',
        },
      }
    }
    const entry = await root.commit((tx) => tx.entry(AssistantEntry, result.answer), ctx)
    const message = entry?.model?.[0]
    if (message?.role !== 'assistant') return uncertain
    const answer = message.content
      .filter((c) => c.type === 'text')
      .map((c) => c.text)
      .join('\n')
      .trim()
    render(answer)
    const stats = sessionStats(
      model,
      {
        tokens,
        contextUsage: { contextWindow: capacity, tokens: message.usage.totalTokens || null },
      },
      breakdown,
    )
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
    process.off('SIGINT', pause)
    if (cancel) process.off('SIGTERM', cancel)
    await harness.close(ctx)
  }
}
