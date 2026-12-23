import { projectApp, type AppView } from '../../shared/model.ts'
import { InputError } from '../../server/input-error.ts'
import type { ServerFacet } from '../../server/thing-host.ts'
export default {
  app: {
    coding: projectApp.parse({
      version: 1,
      id: 'coding',
      name: '코딩',
      actions: [
        { id: 'threads', name: '프로젝트 대화', kind: 'threads' },
        { id: 'recent', name: '최근 작업', kind: 'runs' },
        {
          id: 'review',
          name: '변경 검토',
          kind: 'prompt',
          instructions:
            '현재 프로젝트의 변경 사항을 검토하고 오류 가능성과 검증이 필요한 부분을 파일별로 보고하세요. 파일을 수정하지 마세요.',
        },
      ],
    }),
  },
  kind: {
    prompt: {
      live: false,
      listError: '대화를 지정하고 app.run으로 실행하세요.',
      read: () => [],
      prompt(app, action, input) {
        if (action.kind !== 'prompt') throw new InputError('조회 전용 기능입니다.')
        return ['[프로젝트 앱 · ' + app + ' / ' + action.name + ']', action.instructions, input]
          .filter(Boolean)
          .join('\n\n')
      },
    },
    threads: {
      live: true,
      read: ({ db, project }) =>
        db
          .prepare(
            "SELECT id,name,paused FROM threads WHERE project=? AND kind='project' ORDER BY rowid DESC",
          )
          .all(project) as AppView['items'],
    },
    runs: {
      live: true,
      read: ({ db, project }, action) =>
        db
          .prepare(
            "SELECT r.id,r.thread,t.name,r.title,r.phase,r.created,r.finished FROM runs r JOIN threads t ON t.id=r.thread WHERE t.project=? AND t.kind='project' ORDER BY r.rowid DESC LIMIT ?",
          )
          .all(project, action.kind === 'runs' ? action.limit : 0) as AppView['items'],
    },
  },
} satisfies ServerFacet
