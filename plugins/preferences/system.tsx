import { useEffect, useState } from 'react'
import { CheckCircle2, RefreshCw } from 'lucide-react'
import { useOrbit, Avatar } from '../../web/ui.tsx'
import { mac, Environment, Remote } from '../../web/device.tsx'
import { configure, useDevice, type Device } from '../../web/preferences.ts'
import { Scope } from './execution.tsx'
import { Check, Choice, Row, useHost, Range } from './controls.tsx'
import type { Storage } from '../../server/storage.ts'
import { PackagePreview } from '../records/preview.tsx'
import type { Project } from '../../shared/model.ts'

type Info = Awaited<ReturnType<Storage['info']>>
const headers = { 'X-Orbit-Client': '1' }
async function request<T>(url: string, post = false): Promise<T> {
  const r = await fetch('/api/' + url, { method: post ? 'POST' : 'GET', headers })
  const result = await r.json()
  if (!r.ok) throw new Error(result.error || '요청을 완료하지 못했습니다.')
  return result
}
function bytes(n: number) {
  return n >= 1024 ** 3
    ? (n / 1024 ** 3).toFixed(1) + ' GB'
    : n >= 1024 ** 2
      ? (n / 1024 ** 2).toFixed(1) + ' MB'
      : Math.ceil(n / 1024) + ' KB'
}
export function BrowserOptions() {
  const device = useDevice()
  const [note, say] = useState('')
  return (
    <>
      <section>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const url = String(new FormData(e.currentTarget).get('home')).trim()
            say(
              configure({ home: url })
                ? '저장했습니다.'
                : '로그인 정보가 없는 http 또는 https 주소를 입력하세요.',
            )
          }}
        >
          <Row title="시작 페이지" hint="새 브라우저를 처음 연결할 때 엽니다. 비워 두면 기본 화면을 엽니다.">
            <div className="option-inline">
              <input
                type="url"
                aria-label="시작 페이지"
                name="home"
                defaultValue={device.home}
                placeholder="https://…"
                maxLength={2048}
              />
              <button>저장</button>
            </div>
          </Row>
          <small role="status">{note}</small>
        </form>
        <Choice
          title="검색 엔진"
          value={device.engine}
          options={[
            ['google', 'Google'],
            ['naver', '네이버'],
            ['duckduckgo', 'DuckDuckGo'],
          ]}
          change={(engine) => configure({ engine: engine as Device['engine'] })}
        />
        <Choice
          title="답변의 웹 링크"
          value={device.links}
          options={[
            ['external', '외부 브라우저'],
            ['orbit', 'Orbit 브라우저'],
            ['ask', '매번 선택'],
          ]}
          change={(links) => configure({ links: links as Device['links'] })}
        />
        <Check
          field="backgroundLink"
          title="Orbit 링크를 백그라운드 탭에서 열기"
          hint="브라우저 패널을 열고 현재 탭은 유지합니다."
        />
        <Range title="기본 확대 비율" field="browserZoom" min={0.5} max={2} step={0.1} unit="%" />
        <p className="hint">
          대화마다 격리된 Chrome 프로필을 사용합니다. 작은 패널은 최소 화면 폭에 맞게 조정합니다.
        </p>
      </section>
      <Scope topic="browser" />
    </>
  )
}
export function General() {
  const { state, go, edit } = useOrbit()
  return (
    <>
      <section>
        <Row title="기본 세션" hint="채팅과 터미널은 같은 대화 기록을 사용합니다.">
          <button onClick={() => go('settings', 'sessions')}>
            {state.policy?.surface === 'terminal' ? '터미널' : '채팅'} · 변경
          </button>
        </Row>
        <Row title="전체 검색" hint="메시지 내용, 봇, 프로젝트와 작업 페이지를 찾습니다.">
          <button onClick={() => edit({ kind: 'search' })}>검색 열기</button>
        </Row>
        <Row title="사용량" hint="모델, 봇, 프로젝트의 토큰과 계정 한도를 확인합니다.">
          <button onClick={() => go('usage')}>사용량 보기</button>
        </Row>
      </section>
      <section>
        <h2>실행 환경</h2>
        {state.release && (
          <small>
            orbit {state.release.version} · {state.release.revision.slice(0, 8)}
          </small>
        )}
        <Environment />
      </section>
      <section>
        <Row title="시작 안내">
          <button onClick={() => go('setup')}>다시 보기</button>
        </Row>
      </section>
    </>
  )
}
type HostInfo = {
  machine: string
  clients: { kind: string; remote: boolean; since: number }[]
  update?: { status: string; checkedAt: number }
}
function HostStatus({ updates = false }: { updates?: boolean }) {
  const [info, show] = useState<HostInfo>()
  const [note, say] = useState('')
  const refresh = () => {
    say('확인 중…')
    void request<HostInfo>('connections')
      .then((data) => {
        show(data)
        say('')
      })
      .catch(() => say('호스트에 연결할 수 없습니다.'))
  }
  useEffect(refresh, [])
  const reported = info?.update
  const labels: Record<string, string> = {
    current: '최신 상태',
    deployed: '설치 완료',
    building: '빌드 중',
    'waiting-for-idle': '작업이나 패널 종료 대기 중',
    recovered: '이전 버전 복구',
    'update-error': '오류',
  }
  return (
    <section>
      <div className="subhead">
        <h2>{updates ? '자동 업데이트 기록' : '연결 중인 기기와 창'}</h2>
        <button onClick={refresh}>새로고침</button>
      </div>
      {note && <small role="status">{note}</small>}
      {info &&
        (updates ? (
          <p>
            {reported
              ? (labels[reported.status] ?? reported.status) +
                ' · ' +
                new Date(reported.checkedAt).toLocaleString('ko-KR')
              : '자동 업데이트 점검 기록이 없습니다.'}
          </p>
        ) : (
          <>
            <p>호스트 · {info.machine}</p>
            {info.clients.map((v, i) => (
              <Row
                key={i}
                title={v.kind + ' · ' + (v.remote ? '원격' : '로컬')}
                hint={new Date(v.since).toLocaleString('ko-KR') + '부터 연결됨'}
              >
                <span />
              </Row>
            ))}
            <p className="hint">
              현재 연결된 창과 탭 기준입니다. 같은 기기도 여러 번 표시될 수 있습니다. 기기 식별 정보는
              보관하지 않습니다.
            </p>
          </>
        ))}
    </section>
  )
}
export function Diagnostics() {
  const { state } = useOrbit()
  const [note, say] = useState('')
  const [pending, wait] = useState(false)
  async function check() {
    wait(true)
    say('')
    try {
      const [, info] = await Promise.all([
        request('tools/refresh', true),
        request<{ working: boolean; panels: number; held: boolean }>('deployment'),
      ])
      say(
        '호스트 연결됨 · ' +
          (info.held ? '업데이트 준비 중' : info.working ? '작업 중' : '대기 중') +
          ' · 패널 ' +
          info.panels +
          '개',
      )
    } catch {
      say('호스트 연결을 확인하지 못했습니다. 호스트 Mac에서 orbit doctor를 실행하세요.')
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <section>
        <div className="subhead">
          <h2>연결 진단</h2>
          <button onClick={check} disabled={pending}>
            <RefreshCw />
            다시 확인
          </button>
        </div>
        <small role="status">{note}</small>
        <Environment />
      </section>
      <HostStatus updates />
      <section>
        <Check
          field="deferReload"
          title="업데이트 후 앱 다시 열기 미루기"
          hint="이 기기에서 새 버전을 적용할 시점을 직접 선택합니다. 호스트의 자동 업데이트는 계속됩니다."
        />
      </section>
      <section>
        <h2>최근 실패 및 확인이 필요한 작업</h2>
        {state.completed
          ?.filter((r) => r.phase !== 'done')
          .slice(0, 6)
          .map((r) => (
            <Row
              key={r.id}
              title={r.title || state.threads.find((t) => t.id === r.thread)?.name || '대화'}
              hint={r.phase === 'uncertain' ? '실행 결과를 직접 확인하세요.' : '실패'}
            >
              <button
                onClick={() => {
                  location.hash = 'thread/' + r.thread + '/' + r.id
                }}
              >
                기록 보기
              </button>
            </Row>
          ))}
        {!state.completed?.some((r) => r.phase !== 'done') && (
          <small>최근 작업에서 발견된 오류가 없습니다.</small>
        )}
      </section>
      <section>
        <Row title="설치 버전" hint={state.release?.revision.slice(0, 12) ?? '개발 빌드'}>
          <span>{state.release?.version ?? state.mode}</span>
        </Row>
        <Row
          title="업데이트 및 복구"
          hint="호스트 Mac의 터미널에서 orbit updates로 최근 결과를 확인하고 orbit update로 다시 점검합니다. 실행 중인 작업과 초안은 먼저 마무리하세요."
        >
          <code>orbit doctor</code>
        </Row>
      </section>
    </>
  )
}
export function Connection() {
  return (
    <>
      <HostStatus />
      <Remote />
      <section>
        <Row title="이 기기" hint={location.host}>
          <span>{mac ? 'Mac 앱' : '웹'}</span>
        </Row>
        <p className="hint">
          호스트 Mac에서 orbit url로 접속 주소를 확인합니다. 원격 연결에는 Cloudflare Access 또는 Tailscale
          인증이 필요합니다.
        </p>
      </section>
    </>
  )
}
export function StoragePage() {
  const { state, go } = useOrbit()
  const { policy, save, busy } = useHost()
  const [info, show] = useState<Info>()
  const [note, say] = useState(''),
    [pending, wait] = useState(false)
  const [thread, choose] = useState('')
  const id = thread || state.threads[0]?.id
  const [snapshot, pick] = useState('')
  const selected = snapshot && info?.snapshots.includes(snapshot) ? snapshot : info?.snapshots[0]
  async function prune(id: string) {
    if (
      !confirm(
        new Date(Number(id.split('-')[1])).toLocaleString('ko-KR') +
          ' 백업만 영구 삭제할까요? 복원할 수 없습니다.',
      )
    )
      return
    wait(true)
    try {
      const r = await fetch('/api/storage/prune/' + id, {
        method: 'POST',
        headers: { ...headers, 'X-Orbit-Confirm': id },
      })
      if (!r.ok) throw Error((await r.json()).error)
      await load()
      say('선택한 백업을 삭제했습니다.')
    } catch (e) {
      say(e instanceof Error ? e.message : '정리하지 못했습니다.')
    } finally {
      wait(false)
    }
  }
  async function load() {
    try {
      show(await request<Info>('storage'))
    } catch {
      say('저장공간을 확인하지 못했습니다.')
    }
  }
  useEffect(() => {
    void load()
  }, [])
  async function manage(action: 'backup' | 'restore' | 'export') {
    if (
      action === 'restore' &&
      !confirm(
        '선택한 백업을 새 폴더로 복원할까요? 현재 데이터는 그대로 유지하며 복원본의 자동화는 일시 정지됩니다.',
      )
    )
      return
    say('')
    wait(true)
    try {
      if (action === 'backup') {
        const result = await request<{ id: string }>('storage/backup', true)
        pick(result.id)
        say('세션과 작업 기록을 백업했습니다.')
        await load()
      } else if (action === 'restore') {
        const result = await request<{ folder: string }>('storage/restore/' + selected, true)
        say('새 폴더로 복원했습니다. 호스트를 중지하고 복원본을 검토한 뒤 전환하세요. ' + result.folder)
      } else {
        const data = await request('transcript/' + id)
        const json = JSON.stringify(data, null, 2)
        if (mac) {
          if (!(await mac.postMessage({ exportConversation: json }))) return
        } else {
          const a = document.createElement('a')
          a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
          a.download = 'orbit-conversation.json'
          a.click()
          setTimeout(() => URL.revokeObjectURL(a.href), 60000)
        }
        say('내보내기 요청을 보냈습니다.')
      }
    } catch (error) {
      say(error instanceof Error ? error.message : '요청에 실패했습니다.')
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <section>
        <div className="subhead">
          <h2>호스트 저장공간</h2>
          <button onClick={load} disabled={pending}>
            새로고침
          </button>
        </div>
        {info ? (
          <>
            <small className="storage-path">{info.root}</small>
            <dl className="storage-breakdown">
              {(
                [
                  ['작업 기록과 설정', info.database],
                  ['Pi 세션', info.transcripts],
                  ['봇 작업 폴더', info.staff],
                  ['브라우저 프로필', info.profiles],
                  ['백업', info.backups],
                  ['디스크 여유 공간', info.free],
                ] as const
              ).map(([label, n]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{bytes(n)}</dd>
                </div>
              ))}
            </dl>
            {info.error && <p role="alert">{info.error}</p>}
          </>
        ) : (
          <small>호스트에서 사용량을 확인합니다.</small>
        )}
      </section>
      <section>
        <h2>큰 대화 기록</h2>
        <p className="hint">지시와 최종 답변의 크기 기준 상위 10개입니다. 내보내기 전에 내용을 확인하세요.</p>
        {info?.history?.map((row) => (
          <Row
            key={row.id}
            title={state.threads.find((t) => t.id === row.id)?.name ?? '대화'}
            hint={row.count + '건 · ' + bytes(row.bytes)}
          >
            <button onClick={() => go('thread', row.id)}>대화 보기</button>
          </Row>
        ))}
        <h2>개인정보와 텔레메트리</h2>
        <p className="hint">
          Orbit은 별도 사용 분석 서버로 대화 기록을 전송하지 않습니다. Pi 요청은 선택한 모델 제공자에
          전달됩니다. 백업과 내보내기에는 민감한 답변이 포함될 수 있습니다.
        </p>
      </section>
      <section>
        <h2>백업 및 복원</h2>
        <p className="hint">
          호스트의 backups 폴더에 작업 기록·설정 DB와 Pi 세션을 함께 저장합니다. 프로젝트 원본, 봇 작업 폴더,
          브라우저 프로필, 기기별 설정은 포함하지 않습니다. 백업에는 민감한 대화가 포함될 수 있습니다.
        </p>
        <Choice
          title="자동 백업"
          hint="호스트가 실행 중이며 대기 중이거나 실행 중인 업무가 없을 때만 만듭니다."
          value={policy.backupDays}
          disabled={busy || pending}
          change={(v) => void save({ backupDays: Number(v) as 0 | 1 | 7 })}
          options={[
            [0, '사용 안 함'],
            [1, '매일'],
            [7, '매주'],
          ]}
        />
        <Row title="수동 백업" hint="백업 중에는 새 작업을 시작하지 않습니다.">
          <button onClick={() => manage('backup')} disabled={pending || !info || info.busy}>
            지금 백업
          </button>
        </Row>
        <Choice
          title="백업 보관 기간"
          hint="기간이나 용량을 초과해도 자동 삭제하지 않습니다. 최신 백업은 항상 보존합니다."
          value={policy.keepDays}
          disabled={busy || pending}
          options={[0, 7, 14, 30, 90, 180, 365].map((n) => [n, n ? n + '일' : '제한 없음'])}
          change={(n) => void save({ keepDays: Number(n) }).then(load)}
        />
        <Choice
          title="백업 용량 기준"
          value={policy.backupGB}
          disabled={busy || pending}
          options={[0, 1, 2, 5, 10, 20, 50, 100].map((n) => [n, n ? n + ' GiB' : '제한 없음'])}
          change={(n) => void save({ backupGB: Number(n) }).then(load)}
        />
        {info?.review?.map((x) => (
          <Row
            key={x.id}
            title={new Date(Number(x.id.split('-')[1])).toLocaleString('ko-KR')}
            hint={
              bytes(x.bytes) +
              ' · ' +
              [x.expired ? '기간 초과' : '', x.excess ? '용량 초과' : ''].filter(Boolean).join(', ')
            }
          >
            <button
              disabled={pending || busy || location.hostname !== '127.0.0.1'}
              onClick={() => void prune(x.id)}
            >
              백업 삭제
            </button>
          </Row>
        ))}
        {!!info?.snapshots.length && (
          <>
            <Choice
              title="복원할 백업"
              value={selected ?? ''}
              change={pick}
              disabled={pending}
              options={info.snapshots.map((s) => [
                s,
                new Date(Number(s.split('-')[1])).toLocaleString('ko-KR'),
              ])}
            />
            <Row
              title="새 폴더로 복원"
              hint="운영 데이터를 덮어쓰지 않습니다. 자동화가 정지된 복사본을 restored 폴더에 만듭니다."
            >
              <button onClick={() => manage('restore')} disabled={!selected || pending}>
                복원
              </button>
            </Row>
          </>
        )}
      </section>
      <section>
        <h2>대화 내보내기</h2>
        <Choice
          title="대화"
          value={id ?? ''}
          options={state.threads.map((t) => [t.id, t.name])}
          change={choose}
        />
        <Row title="메시지 및 결과" hint="지침과 인증 설정은 제외됩니다.">
          <button disabled={!id || pending} onClick={() => manage('export')}>
            JSON 내보내기
          </button>
        </Row>
      </section>
      <p className="storage-note" role="status">
        {pending ? '처리 중…' : note}
      </p>
    </>
  )
}
export function Archived() {
  const { state, go, busy, execute } = useOrbit()
  const archived = state.threads.filter((t) => t.archived)
  return (
    <section>
      <h2>보관한 봇과 대화</h2>
      {archived.map((t) => (
        <div key={t.id} className="subhead">
          <button className="plain" onClick={() => go('thread', t.id)}>
            <Avatar thread={t} />
            {t.name}
          </button>
          <button
            disabled={busy}
            onClick={() =>
              void execute(
                t.kind === 'room'
                  ? { type: 'room.archive', id: t.id, revision: t.roomRevision!, archived: false }
                  : t.kind === 'staff'
                    ? { type: 'staff.archive', id: t.id, archived: false }
                    : { type: 'session.archive', id: t.id, archived: false },
              )
            }
          >
            복원
          </button>
        </div>
      ))}
      {state.automations.some((a) => a.archived) && <h2>보관한 자동화</h2>}
      {state.automations
        .filter((a) => a.archived)
        .map((a) => (
          <Row key={a.id} title={a.name} hint="복원 후 직접 재개하세요.">
            <button
              disabled={busy}
              onClick={() => void execute({ type: 'automation.archive', id: a.id, archived: false })}
            >
              복원
            </button>
          </Row>
        ))}
      <h2>삭제한 작업 페이지</h2>
      {(state.trash ?? []).map((page) => (
        <Row
          key={page.id}
          title={page.name}
          hint={page.project + ' · ' + new Date(page.removed).toLocaleDateString('ko-KR')}
        >
          <div className="option-inline">
            <button
              disabled={busy}
              onClick={() => void execute({ type: 'trash.restore', id: page.id, revision: page.revision })}
            >
              복원
            </button>
            <button
              disabled={busy}
              onClick={() => {
                if (confirm(page.name + ' 페이지와 모든 항목을 영구 삭제할까요? 되돌릴 수 없습니다.'))
                  void execute({ type: 'trash.purge', id: page.id, revision: page.revision })
              }}
            >
              영구 삭제
            </button>
          </div>
        </Row>
      ))}
      {!state.trash?.length && <small>삭제한 작업 페이지가 없습니다.</small>}
      <p className="hint">
        {archived.length
          ? '복원해도 자동화는 일시 정지 상태로 남습니다.'
          : '보관한 항목이 없습니다. 세션을 보관하면 여기에서 복원할 수 있습니다.'}
      </p>
    </section>
  )
}
type Installed = {
  id: string
  name: string
  enabled: boolean
  version: number
  digest: string
  agentEdit: boolean
}
export function SelectProject({ children }: { children: (project: Project) => React.ReactNode }) {
  const { state, edit } = useOrbit(),
    [id, set] = useState('')
  const project = state.projects.find((p) => p.id === id) ?? state.projects[0]
  return !project ? (
    <Row title="연결된 프로젝트가 없습니다.">
      <button onClick={() => edit({ kind: 'project' })}>프로젝트 추가</button>
    </Row>
  ) : (
    <>
      <Choice
        title="프로젝트"
        options={state.projects.map((p) => [p.id, p.id])}
        value={project.id}
        change={set}
      />
      <div key={project.id}>{children(project)}</div>
    </>
  )
}
function InstalledPlugins({ project }: { project: Project }) {
  const { busy, execute, go } = useOrbit()
  const [items, show] = useState<Installed[]>()
  const [error, say] = useState('')
  const reload = () => {
    say('')
    void request<Installed[]>('plugins/installed?' + new URLSearchParams({ project: project.id }))
      .then(show)
      .catch(() => say('설치 상태를 확인하지 못했습니다.'))
  }
  useEffect(reload, [project.id])
  return (
    <>
      {items?.map((item) => (
        <Row
          key={item.id}
          title={item.name + ' · v' + item.version}
          hint={
            item.enabled
              ? item.agentEdit && project.pageAccess === 'edit'
                ? '봇 편집 허용'
                : '봇 편집 안 함'
              : '사용 중지'
          }
        >
          <button
            disabled={busy}
            onClick={async () => {
              if (
                !confirm(
                  item.enabled
                    ? '이 플러그인을 중지할까요?'
                    : item.name +
                        ' v' +
                        item.version +
                        '을 다시 사용합니다. ' +
                        (item.agentEdit
                          ? '프로젝트에 편집 권한이 있으면 봇도 항목을 수정할 수 있습니다.'
                          : ''),
                )
              )
                return
              const fields = { id: item.id, project: project.id, current: item.version }
              if (
                await execute(
                  item.enabled
                    ? { type: 'plugin.disable', ...fields }
                    : { type: 'plugin.restore', ...fields, version: item.version, approve: item.digest },
                )
              )
                reload()
            }}
          >
            {item.enabled ? '사용 중지' : '다시 사용'}
          </button>
        </Row>
      ))}
      {items?.length === 0 && <p className="hint">이 프로젝트에 설치한 SDK 플러그인이 없습니다.</p>}
      {error && <p role="alert">{error}</p>}
      <PackagePreview project={project.id} installed={reload} />
      <Row title="프로젝트 도구 및 작업 페이지 권한" hint="프로젝트를 열고 오른쪽 위 설정에서 변경하세요.">
        <button onClick={() => go('project', project.id)}>
          <CheckCircle2 />
          프로젝트 열기
        </button>
      </Row>
    </>
  )
}
export function Plugins() {
  return (
    <section>
      <SelectProject>{(project) => <InstalledPlugins project={project} />}</SelectProject>
    </section>
  )
}
