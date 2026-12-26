import type { Connection, Snapshot, Thread, Turn } from './bridge.ts'

// A new, short-lived workspace per visit. This module has no native or network imports.
export function sampleConnection(): Connection {
  const machine = '체험 모드'
  return { id: 'offline-sample', address: '', machine, expires: 0, sample: new Sample(machine) }
}
type Item = Turn & { thread: string }
export class Sample {
  private readonly threads: Thread[]
  private readonly items: Item[] = []
  private readonly machine: string
  private version = 0
  constructor(machine: string) {
    this.machine = machine
    const make = (id: string, name: string, role: string, icon: string): Thread => ({
      id,
      name,
      role,
      icon,
      kind: 'staff',
      project: null,
      main: undefined,
      archived: 0,
      paused: 0,
      members: undefined,
      roomRevision: undefined,
      approve: id === 'review',
      tools: [],
      engine: 'orbit',
      latest: undefined,
    })
    this.threads = [
      make('design', '디자인', '시안 비교', 'crew:0'),
      make('review', '기획', '일정 검토', 'crew:1'),
      make('research', '리서치', '인터뷰 정리', 'crew:2'),
      make('report', '업무 분석', '주간 요약', 'crew:3'),
      make('launch', '출시 준비', '체크리스트', 'crew:4'),
    ]
    const today = '오늘의 일정',
      week = '주간 요약'
    const gallery = {
      type: 'gallery',
      title: '홈 화면 시안',
      scenes: [
        {
          label: today,
          panels: [
            {
              kind: 'mockup',
              layout: 'card',
              caption: today,
              accent: 'green',
              heading: today,
              rows: [
                { label: '시안 공유', value: '10:00' },
                { label: '인터뷰 준비', value: '13:00' },
                { label: '디자인 리뷰', value: '16:30' },
              ],
            },
          ],
        },
        {
          label: week,
          panels: [
            {
              kind: 'mockup',
              layout: 'card',
              caption: week,
              accent: 'violet',
              heading: week,
              rows: [
                { label: '완료', value: '8' },
                { label: '진행 중', value: '3' },
              ],
            },
          ],
        },
      ],
    }
    const visual = (data: object) => '```orbit-ui\n' + JSON.stringify(data) + '\n```'
    this.add(
      'report',
      week,
      visual({
        type: 'chart',
        title: '작업별 소요 시간',
        unit: '분',
        points: [
          { label: '인터뷰 준비', value: 90 },
          { label: '디자인 리뷰', value: 45 },
          { label: '시안 공유', value: 20 },
        ],
      }),
      60,
      false,
    )
    this.add(
      'launch',
      '작업 목록',
      visual({
        type: 'checklist',
        title: '출시 준비',
        items: ['인터뷰 정리', '시안 공유', '디자인 리뷰', '일정 검토'],
      }),
      45,
      false,
    )
    this.add(
      'research',
      '인터뷰 결과를 정리해 줘.',
      '가장 많이 나온 요청은 일정과 할 일을 한 화면에서 보는 기능입니다.',
      16,
    )
    this.add(
      'design',
      '홈 화면 시안을 비교해 줘.',
      '시안을 선택한 뒤 입력창에 추가해 보세요.' + '\n\n' + visual(gallery),
      6,
    )
    this.add('review', '이번 주 일정을 정리해 줘.', null, 2)
  }
  private add(
    thread: string,
    prompt: string,
    result: string | null,
    minutes: number,
    unread = true,
    id: string = crypto.randomUUID(),
  ) {
    const created = Date.now() - minutes * 60000
    this.items.push({
      id,
      thread,
      prompt,
      created,
      result,
      phase: result ? 'done' : 'approval',
      started: result ? created : null,
      finished: result ? created : null,
      title: null,
      revision: crypto.randomUUID(),
      unread: unread && result ? 1 : 0,
      attachments: 0,
      speaker: undefined,
      round: undefined,
      activity: undefined,
      held: false,
      resume: undefined,
      question: false,
      reviewable: true,
      context: undefined,
      directions: undefined,
    })
    if (this.items.length > 200)
      this.items.splice(
        this.items.findIndex((t) => t.phase === 'done'),
        1,
      )
    return id
  }
  snapshot(thread?: string): Snapshot {
    const threads = this.threads.map((t) => {
      const last = this.items.findLast((item) => item.thread === t.id)
      return {
        ...t,
        latest: last && {
          thread: t.id,
          phase: last.phase,
          created: last.created,
          prompt: last.prompt,
          title: last.title,
        },
      }
    })
    return {
      version: String(this.version),
      machine: this.machine,
      expires: 0,
      pushReady: false,
      push: false,
      completed: false,
      threads,
      mode: 'preview',
      intelligence: true,
      earlier: false,
      alerts: this.items
        .filter((i) => i.phase === 'approval' || i.unread)
        .map((i) => ({
          id: i.id,
          thread: i.thread,
          phase: i.phase,
          created: i.created,
          question: false,
          unread: !!i.unread,
          summary: i.prompt,
        })),
      runs: this.items.filter((i) => i.thread === thread).map((i) => ({ ...i })),
    }
  }
  action(command: object) {
    const c = command as Record<string, unknown>
    if (
      c.type === 'message.send' &&
      typeof c.prompt === 'string' &&
      typeof c.request === 'string' &&
      typeof c.thread === 'string' &&
      this.threads.some((t) => t.id === c.thread)
    ) {
      if (!this.items.some((i) => i.id === c.request)) {
        this.add(
          c.thread,
          c.prompt,
          '체험용 답변입니다. 실제 메시지를 보내거나 작업을 실행하지 않았습니다.',
          0,
          false,
          c.request,
        )
        this.version++
      }
      return { id: c.request }
    }
    const item = this.items.find((i) => i.id === c.id)
    if (!item) throw Error('input')
    if (c.type === 'run.read' && item.phase === 'done') item.unread = 0
    else if (
      c.type === 'run.review' &&
      item.phase === 'approval' &&
      item.revision === c.revision &&
      (c.decision === 'approve' || c.decision === 'reject')
    ) {
      item.phase = c.decision === 'approve' ? 'done' : 'rejected'
      item.finished = Date.now()
      item.revision = crypto.randomUUID()
      if (item.phase === 'done')
        item.result = [
          '체험용 일정입니다.',
          '',
          '- ' + '월요일: 인터뷰 준비',
          '- ' + '수요일: 디자인 리뷰',
          '- ' + '금요일: 시안 공유',
        ].join('\n')
    } else throw Error('input')
    this.version++
    return { id: item.id }
  }
}
