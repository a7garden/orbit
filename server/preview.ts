// Explicit, ephemeral sandbox: real Pi Roam with a local, deterministic model.
import { createServer } from 'node:http'
import { join } from 'node:path'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import type { Workspace } from '../workspace.ts'

export const previewReply =
  '테스트 모델이 요청을 받았습니다. 실제 도구를 실행하거나 외부 서비스에 접속하지 않았습니다.'

export async function makePreview() {
  const home = mkdtempSync(join(tmpdir(), 'orbit-'))
  const dir = join(home, 'pi')
  mkdirSync(dir, { mode: 0o700 })
  const model = createServer(async (req, res) => {
    for await (const _ of req) {
      /* no storage or network forwarding */
    }
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    for (const chunk of [
      { delta: { role: 'assistant', content: previewReply }, finish_reason: null },
      { delta: {}, finish_reason: 'stop' },
    ]) {
      res.write(
        'data: ' +
          JSON.stringify({
            id: 'chatcmpl-orbit',
            object: 'chat.completion.chunk',
            model: 'orbit-model',
            created: Math.floor(Date.now() / 1000),
            choices: [{ index: 0, ...chunk }],
          }) +
          '\n\n',
      )
    }
    res.end('data: [DONE]\n\n')
  })
  model.listen(0, '127.0.0.1')
  await once(model, 'listening')
  const addr = model.address()
  if (!addr || typeof addr === 'string') throw Error('테스트 모델을 열 수 없습니다.')
  writeFileSync(
    join(dir, 'models.json'),
    JSON.stringify({
      providers: {
        offline: {
          baseUrl: 'http://127.0.0.1:' + addr.port + '/v1',
          api: 'openai-completions',
          apiKey: 'offline',
          models: [{ id: 'orbit-model', name: 'Orbit local', contextWindow: 32000, maxTokens: 2048 }],
        },
      },
    }),
  )
  writeFileSync(
    join(dir, 'pi.json'),
    JSON.stringify({
      kinds: {
        'pi.sessions.defaults': {
          value: {
            model: {
              provider: { thing: 'pi.providers.compatible:offline' },
              model: 'orbit-model',
              thinking: 'off',
            },
          },
        },
      },
    }),
  )
  return {
    dir: home,
    env: { HOME: home, PATH: process.env.PATH, TMPDIR: home, LANG: 'en_US.UTF-8' },
    close() {
      model.closeAllConnections()
      model.close()
      rmSync(home, { recursive: true, force: true })
    },
    seed(db: Workspace) {
      const project = join(home, 'Moonlight')
      mkdirSync(project)
      db.addGroup('Game Studio', '실제 조작을 검증하고 실행 전 음소거합니다.')
      db.addGroup('Pixel Art', '픽셀 격자와 기존 팔레트를 유지합니다.', 'Game Studio')
      db.execute({
        type: 'project.add',
        id: 'Moonlight',
        folder: project,
        group: 'Pixel Art',
        packs: [],
        icon: '3:2',
      })
      const ops = db.execute({
        type: 'staff.add',
        name: '운영실장',
        icon: 'crew:0',
        role: '각 봇의 진행 상황을 확인하고 승인이 필요한 일을 정리합니다.',
        project: null,
      })
      const qa = db.execute({
        type: 'staff.add',
        name: '게임 QA',
        icon: '4:3',
        role: '테스트 결과를 검토하고 재현 순서와 함께 보고합니다.',
        project: 'Moonlight',
      })
      db.execute({
        type: 'staff.add',
        name: '리서처',
        icon: 'crew:1',
        role: '공개 자료의 근거를 확인해 보고합니다.',
        project: null,
      })
      const daily = db.execute({
        type: 'automation.save',
        thread: ops,
        name: '일일 업무 보고',
        prompt: '오늘 완료한 일과 지연된 일, 대표의 결정이 필요한 일을 구분해서 알려줘.',
        schedule: { kind: 'weekdays', at: '18:00' },
        approval: true,
      })
      db.execute({
        type: 'automation.save',
        thread: qa,
        name: '릴리스 전 점검',
        prompt: '최근 테스트 결과에서 배포 전에 확인할 항목을 알려줘.',
        schedule: { kind: 'weekly', day: 5, at: '10:00' },
        approval: true,
      })
      db.execute({ type: 'automation.run', id: daily, request: crypto.randomUUID() })
    },
  }
}
