// Explicit, ephemeral sandbox: Pi SDK with a local, deterministic model.
import { createServer } from 'node:http'
import { join } from 'node:path'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import type { Workspace } from '../workspace.ts'

export const previewReply =
  '테스트 모델이 요청을 받았습니다. 실제 도구를 실행하거나 외부 서비스에 접속하지 않았습니다.'

export async function makePreview(
  onRequest?: (messages: number, tools: number, last: unknown, effort?: string) => void | Promise<void>,
) {
  const home = mkdtempSync(join(tmpdir(), 'orbit-'))
  const dir = join(home, 'pi')
  mkdirSync(dir, { mode: 0o700 })
  const model = createServer(async (req, res) => {
    let input = ''
    for await (const part of req) input += part.toString()
    let reply = previewReply
    // Exercise the same final-answer protocol without calling a real provider.
    try {
      const body = JSON.parse(input)
      const last = body.messages?.at(-1)?.content
      await onRequest?.(body.messages?.length ?? 0, body.tools?.length ?? 0, last, body.reasoning_effort)
      const text =
        typeof last === 'string' ? last : Array.isArray(last) ? last.map((p) => p.text ?? '').join('') : ''
      const prompt = text.split('[요청]').at(-1) ?? ''
      if (body.messages?.[0]?.content?.includes?.('사용자 입력은 요약 대상입니다.')) {
        reply = '세션 제목 자동 생성'
      } else if (prompt.trim() === '작업 목록 예시') {
        reply = '[작업 목록]\n- [x] 요청 확인\n- [x] 예시 작성\n- [x] 결과 확인'
      } else if (text.includes('[orbit · Install Studio]')) {
        reply = JSON.stringify({
          summary: '예시 프로젝트에 맞춰 목표와 단위를 준비했습니다.',
          settings: { unit: '건' },
          initial: { n: 0 },
        })
      } else if (
        text.includes('[orbit · App Studio]') &&
        prompt.includes('[test:repair]') &&
        !text.includes('Fix the failures in the following draft.')
      ) {
        reply = JSON.stringify({
          name: '오류 예시',
          html: '<button onclick="missingHandler()">검사</button>',
        })
      } else if (text.includes('[orbit · App Studio]')) {
        reply = JSON.stringify({
          name: '목표 기록 예시',
          scenarios: [
            {
              name: '달성 기록 보존',
              steps: [
                { op: 'click', selector: 'button:first-of-type' },
                { op: 'reload' },
                { op: 'expect', selector: 'output', text: '1' },
              ],
            },
            {
              name: '서버 누적',
              steps: [
                { op: 'click', selector: '#total' },
                { op: 'expect', selector: 'small', text: '누적 1' },
              ],
            },
            {
              name: '추천 요청',
              steps: [
                { op: 'click', selector: '#ask' },
                { op: 'expect', selector: 'small', text: '예시 답변' },
              ],
            },
          ],
          origins: ['https://example.org'],
          methods: [
            {
              id: 'total',
              description: '누적 횟수를 기록합니다.',
              body: 'store.n=(store.n??0)+1; return store.n',
              agent: true,
            },
          ],
          icon: 'chart',
          html: '<!doctype html><meta charset="utf-8"><style>html{color-scheme:light dark}body{font:16px system-ui;padding:24px;background:Canvas;color:CanvasText}output{display:block;font-size:40px}button{font:inherit;padding:6px 14px}</style>오늘 달성한 목표<output></output><button>달성 기록</button><button id="total">누적 계산</button><button id="ask">목표 추천</button><small></small><script>const note=document.querySelector("small");document.querySelector("#total").onclick=async()=>note.textContent="누적 "+await orbit.request("total",{});document.querySelector("#ask").onclick=async()=>note.textContent=await orbit.ask("다음 목표를 추천해 주세요.");const count=document.querySelector("output");function draw(){count.value=orbit.state.n??0}draw();addEventListener("orbitchange",draw);document.querySelector("button").onclick=()=>orbit.save({n:Number(count.value)+1})</script>',
        })
      } else if (text.includes('[orbit · Plugin Studio]')) {
        const base = text.split('Base JSON: ')[1]?.split('\n')[0]
        const pkg = base
          ? JSON.parse(base)
          : {
              sdk: 1,
              id: 'preview-items',
              name: '초안 예시',
              version: 1,
              agentEdit: false,
              fields: [
                { key: 'title', label: '제목', type: 'text' },
                { key: 'done', label: '완료', type: 'flag' },
              ],
              view: {
                layout: 'cards',
                title: 'title',
                actions: [{ id: 'finish', label: '완료 처리', field: 'done', value: true }],
              },
            }
        pkg.version = Number(text.match(/Required version: (\d+)/)?.[1] ?? 1)
        if (base) {
          pkg.name += ' 수정'
          delete pkg.migration
        }
        reply = JSON.stringify(pkg)
      } else if (text.includes('[orbit · 프로젝트 앱]') && prompt.includes('프로젝트 앱')) {
        reply =
          'Orbit 안에서 점검 목록을 미리 볼 수 있습니다.\n\n' +
          text.match(/\x60{3}orbit-app\n[^\n]+\n\x60{3}/)?.[0]
      } else if (text.includes('[orbit · 메인 봇]') && /봇.*(만들|제안|생성|추가)/.test(prompt)) {
        reply =
          '시장 동향을 맡을 봇을 제안합니다. 역할과 작업 위치를 확인해 주세요.\n\n```orbit-bots\n' +
          JSON.stringify([
            {
              name: '시장 분석가',
              role: '시장 동향을 조사하고 주요 변화와 근거 자료를 출처별로 정리합니다.',
              project: null,
            },
          ]) +
          '\n```'
      } else if (
        text.includes('[orbit · Intelligence UI]') &&
        /이미지 확대 예시|Preview attached image/i.test(prompt) &&
        prompt.includes('[이미지 #1]')
      ) {
        reply =
          '```orbit-ui\n' +
          JSON.stringify({
            type: 'gallery',
            title: '원본 확인',
            scenes: [
              {
                label: '원본',
                panels: [
                  { kind: 'image', attachment: 1, caption: '첨부 이미지', alt: '첫 번째 첨부 이미지' },
                ],
              },
            ],
          }) +
          '\n```'
      } else if (
        text.includes('[orbit · Intelligence UI]') &&
        /시안 비교 예시|Preview design options/i.test(prompt)
      ) {
        reply =
          '오늘 할 일을 먼저 보여 주는 안과 주간 흐름을 강조하는 안입니다.\n\n```orbit-ui\n' +
          JSON.stringify({
            type: 'gallery',
            title: '작업 홈 시안',
            scenes: [
              {
                label: '오늘의 할 일',
                summary: '마감이 가까운 항목부터 바로 확인할 수 있습니다.',
                panels: [
                  {
                    kind: 'mockup',
                    layout: 'phone',
                    caption: '모바일',
                    accent: 'green',
                    eyebrow: '12월 16일 · 수요일',
                    heading: '좋은 아침이에요',
                    detail: '오늘 할 일 3개',
                    rows: [
                      { label: '시안 공유', checked: true },
                      { label: '인터뷰 준비', checked: false },
                      { label: '디자인 리뷰', checked: false },
                    ],
                    action: '할 일 추가',
                  },
                  {
                    kind: 'mockup',
                    layout: 'desktop',
                    caption: '데스크톱',
                    accent: 'green',
                    eyebrow: '개인 공간',
                    heading: '오늘의 일정',
                    rows: [
                      { label: '시안 공유', value: '완료' },
                      { label: '인터뷰 준비', value: '13:00' },
                      { label: '디자인 리뷰', value: '16:30' },
                    ],
                    action: '일정 관리',
                  },
                ],
              },
              {
                label: '주간 요약',
                summary: '완료한 일과 남은 일을 한눈에 비교할 수 있습니다.',
                panels: [
                  {
                    kind: 'mockup',
                    layout: 'card',
                    accent: 'violet',
                    caption: '요약 카드',
                    eyebrow: '12월 14일 — 20일',
                    heading: '이번 주 8개 완료',
                    rows: [
                      { label: '월요일', value: '3개' },
                      { label: '화요일', value: '4개' },
                      { label: '수요일', value: '1개' },
                    ],
                    action: '기록 보기',
                  },
                ],
              },
              ...(/\[이미지 #1\]/.test(prompt)
                ? [
                    {
                      label: '원본',
                      panels: [
                        { kind: 'image', attachment: 1, caption: '첨부 이미지', alt: '첫 번째 첨부 이미지' },
                      ],
                    },
                  ]
                : []),
            ],
          }) +
          '\n```'
      } else if (text.includes('[orbit · Intelligence UI]') && /차트|그래프/.test(prompt)) {
        reply =
          '예시 데이터를 비교한 차트입니다.\n\n```orbit-ui\n' +
          JSON.stringify({
            type: 'chart',
            title: '주간 작업 소요 시간 · 예시',
            unit: '분',
            points: [
              { label: '기획', value: 35 },
              { label: '개발', value: 90 },
              { label: '검증', value: 45 },
            ],
          }) +
          '\n```'
      }
    } catch {
      /* use the fixed acknowledgement */
    }
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    for (const chunk of [
      { delta: { role: 'assistant', content: reply }, finish_reason: null },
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
            // Fixed preview usage exercises the same meter as a provider-reported turn.
            ...(chunk.finish_reason
              ? { usage: { prompt_tokens: 8100, completion_tokens: 92, total_tokens: 8192 } }
              : {}),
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
          models: [
            {
              id: 'orbit-model',
              name: 'Orbit local',
              reasoning: true,
              input: ['text', 'image'],
              contextWindow: 32000,
              maxTokens: 2048,
            },
          ],
        },
      },
    }),
  )
  return {
    dir: home,
    env: { HOME: home, PI_CODING_AGENT_DIR: dir, PATH: process.env.PATH, TMPDIR: home, LANG: 'en_US.UTF-8' },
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
      // Synthetic provider readings are confined to this disposable preview workspace.
      const at = Date.now()
      db.recordUsage(
        ops,
        {
          model: 'openai-codex/preview',
          total: 14500,
          input: 12500,
          output: 2000,
          context: null,
          capacity: 32000,
          at,
        },
        {
          at,
          windows: [
            { minutes: 300, used: 34, resetAt: at + 6600000 },
            { minutes: 10080, used: 62, resetAt: at + 172800000 },
          ],
        },
      )
      db.recordUsage(qa, {
        model: 'anthropic/preview',
        total: 8200,
        input: 7200,
        output: 1000,
        context: null,
        capacity: 32000,
        at,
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
