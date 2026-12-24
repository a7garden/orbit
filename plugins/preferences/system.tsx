import { askConfirm } from '../../web/confirm.ts'
import { useEffect, useState } from 'react'
import { BarChart3, CheckCircle2, Copy, Check as CheckIcon, PanelTop, RefreshCw, Search, Sparkles } from 'lucide-react'
import { useOrbit, Avatar } from '../../web/ui.tsx'
import { mac, Environment } from '../../web/device.tsx'
import { configure, useDevice, type Device } from '../../web/preferences.ts'
import { Scope } from './execution.tsx'
import { Check, Choice, CopyCommand, Group, NavRow, Range, Row, useHost } from './controls.tsx'
import { UpdateManagementCard, type HostConnectionsInfo } from './updates.tsx'
import type { Storage } from '../../server/storage.ts'
import { PackagePreview } from '../records/preview.tsx'
import { searchEngines } from '../../shared/browser.ts'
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
      <Group
        title="내장 브라우저 기본값"
        description="대화마다 격리된 Chrome 프로필을 사용합니다. 작은 패널은 최소 화면 폭에 맞춰 자동 배율로 표시됩니다."
      >
        <Choice
          title="기본 검색 엔진"
          hint="이 기기의 주소창과 새 탭 검색에 사용합니다."
          value={device.engine}
          options={Object.entries(searchEngines).map(([id, engine]) => [id, engine.label])}
          change={(engine) => configure({ engine: engine as Device['engine'] })}
        />
        <form
          className="inline-row-form"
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
          <Row
            title="시작 페이지"
            hint={note || '새 브라우저를 처음 연결할 때 엽니다. 비워 두면 새 탭 검색 화면이 열립니다.'}
          >
            <div className="option-inline">
              <input
                type="url"
                aria-label="시작 페이지"
                name="home"
                defaultValue={device.home}
                placeholder="https://…"
                maxLength={2048}
              />
              <button className="btn-sm">저장</button>
            </div>
          </Row>
        </form>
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
          hint="브라우저 패널을 열고 현재 보고 있는 탭은 유지합니다."
        />
        <Range title="기본 확대 비율" field="browserZoom" min={0.5} max={2} step={0.1} unit="%" />
      </Group>
      <Scope topic="browser" />
    </>
  )
}

export function General() {
  const { state, go, edit } = useOrbit()
  return (
    <>
      <UpdateManagementCard />
      <Group title="작업 공간 바로가기">
        <NavRow
          icon={<PanelTop />}
          title="기본 세션"
          hint="채팅과 터미널은 같은 Pi 대화 기록을 공유합니다."
          summary={state.policy?.surface === 'terminal' ? '터미널' : '채팅'}
          onClick={() => go('settings', 'sessions')}
        />
        <NavRow
          icon={<Search />}
          title="전체 검색"
          hint="메시지 내용, 봇, 프로젝트와 작업 페이지를 한 번에 찾습니다."
          onClick={() => edit({ kind: 'search' })}
        />
        <NavRow
          icon={<BarChart3 />}
          title="사용량"
          hint="모델·봇·프로젝트별 누적 토큰과 계정 한도를 확인합니다."
          onClick={() => go('usage')}
        />
        <NavRow
          icon={<Sparkles />}
          title="시작 안내"
          hint="화면 모드, 기본 엔진과 작업 폴더 연결 안내를 다시 봅니다."
          onClick={() => go('setup')}
        />
      </Group>
      <Group title="실행 환경">
        <Environment />
      </Group>
    </>
  )
}

function ConnectedClientsCard() {
  const [info, show] = useState<HostConnectionsInfo>()
  const [note, say] = useState('')
  const refresh = () => {
    say('확인 중…')
    void request<HostConnectionsInfo>('connections')
      .then((data) => {
        show(data)
        say('')
      })
      .catch(() => say('호스트에 연결할 수 없습니다.'))
  }
  useEffect(refresh, [])

  return (
    <Group
      title="연결 중인 기기와 창"
      description="현재 이벤트 스트림으로 연결된 창과 탭 기준입니다. 기기 식별 정보는 따로 보관하지 않습니다."
      action={
        <button className="btn-sm" onClick={refresh}>
          <RefreshCw />
          새로고침
        </button>
      }
    >
      {info ? (
        <>
          <Row title="호스트 이름" hint="현재 Orbit 서버가 실행 중인 머신입니다.">
            <span className="settings-meta-badge">{info.machine}</span>
          </Row>
          {info.clients.map((v, i) => (
            <Row
              key={i}
              title={v.kind}
              hint={new Date(v.since).toLocaleString('ko-KR') + '부터 연결됨'}
            >
              <span className={'settings-meta-badge' + (v.remote ? ' is-remote' : '')}>
                {v.remote ? '원격 접속' : '로컬'}
              </span>
            </Row>
          ))}
        </>
      ) : (
        <div className="settings-card-pad">
          <small role="status">{note || '연결 정보를 불러오는 중…'}</small>
        </div>
      )}
    </Group>
  )
}

function RemoteAddressCard() {
  const { state } = useOrbit()
  const [copied, setCopied] = useState(false)
  const url = state.webUrl ?? state.serveUrl
  return (
    <Group
      title="다른 기기에서 접속"
      description={
        url
          ? state.webUrl
            ? 'Cloudflare Access에서 소유자 인증을 완료한 뒤 접속할 수 있습니다.'
            : '같은 계정으로 Tailscale에 연결한 기기에서 아래 주소를 여세요.'
          : '현재 이 Mac의 로컬 루프백 주소에서만 접속하도록 설정되어 있습니다.'
      }
    >
      {url ? (
        <div className="settings-card-pad">
          <div className="folder-field">
            <input
              readOnly
              aria-label={state.webUrl ? '웹 주소' : 'Tailscale 주소'}
              value={url}
              onFocus={(e) => e.currentTarget.select()}
            />
            <button
              className="btn-sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url)
                  setCopied(true)
                  setTimeout(() => setCopied(false), 1800)
                } catch {}
              }}
            >
              {copied ? <CheckIcon /> : <Copy />}
              {copied ? '복사됨' : '주소 복사'}
            </button>
          </div>
        </div>
      ) : (
        <Row title="접속 주소 확인" hint="호스트 터미널에서 설정된 로컬·원격 주소를 조회합니다.">
          <CopyCommand command="orbit url" />
        </Row>
      )}
    </Group>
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
        '호스트 정상 응답 · ' +
          (info.held ? '업데이트 준비 중' : info.working ? '작업 실행 중' : '유휴 상태') +
          ' · 열린 패널 ' +
          info.panels +
          '개',
      )
    } catch {
      say('호스트 연결을 확인하지 못했습니다. 호스트 Mac에서 orbit doctor를 실행하세요.')
    } finally {
      wait(false)
    }
  }
  const issues = state.completed?.filter((r) => r.phase !== 'done').slice(0, 6) ?? []

  return (
    <>
      <UpdateManagementCard detailed />

      <Group
        title="연결 진단"
        description={note || '호스트 런타임, Chrome 및 시스템 도구 상태를 다시 점검합니다.'}
        action={
          <button className="btn-sm" onClick={check} disabled={pending}>
            <RefreshCw className={pending ? 'spin' : ''} />
            다시 확인
          </button>
        }
      >
        <Environment />
        <Row
          title="로컬 CLI 진단"
          hint="Pi Durable과 SDK 설치, Chrome, Cua Driver 버전과 macOS 권한을 터미널에서 점검합니다."
        >
          <CopyCommand command="orbit doctor" />
        </Row>
      </Group>

      <Group title="최근 실패 및 확인이 필요한 작업">
        {issues.length ? (
          issues.map((r) => (
            <Row
              key={r.id}
              title={r.title || state.threads.find((t) => t.id === r.thread)?.name || '대화'}
              hint={r.phase === 'uncertain' ? '응답 완료 여부를 대화에서 직접 확인하세요.' : '작업 실패'}
            >
              <button
                className="btn-sm"
                onClick={() => {
                  location.hash = 'thread/' + r.thread + '/' + r.id
                }}
              >
                기록 보기
              </button>
            </Row>
          ))
        ) : (
          <div className="settings-card-pad">
            <small>최근 완료된 작업에서 보고된 오류가 없습니다.</small>
          </div>
        )}
      </Group>
    </>
  )
}

export function Connection() {
  return (
    <>
      <Group title="현재 클라이언트">
        <Row title="이 기기" hint={location.host}>
          <span className="settings-meta-badge">{mac ? 'Mac 앱' : '웹 브라우저'}</span>
        </Row>
      </Group>
      <ConnectedClientsCard />
      <RemoteAddressCard />
    </>
  )
}

export function StoragePage() {
  const { state, go } = useOrbit()
  const { policy, save, busy } = useHost()
  const [info, show] = useState<Info>()
  const [note, say] = useState('')
  const [pending, wait] = useState(false)
  const [thread, choose] = useState('')
  const id = thread || state.threads[0]?.id
  const [snapshot, pick] = useState('')
  const selected = snapshot && info?.snapshots.includes(snapshot) ? snapshot : info?.snapshots[0]

  async function prune(id: string) {
    if (
      !await askConfirm(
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
      !await askConfirm(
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

  const usedTotal = info
    ? info.database + info.transcripts + info.staff + info.profiles + info.backups
    : 0

  return (
    <>
      <Group
        title="호스트 저장공간"
        description={info ? info.root : '호스트 데이터 폴더의 사용량을 확인합니다.'}
        action={
          <button className="btn-sm" onClick={load} disabled={pending}>
            <RefreshCw />
            새로고침
          </button>
        }
      >
        {info ? (
          <>
            <div className="storage-summary-head" data-settings-row="">
              <div>
                <span>Orbit 데이터 합계</span>
                <b>{bytes(usedTotal)}</b>
              </div>
              <div className="align-end">
                <span>디스크 여유 공간</span>
                <b>{bytes(info.free)}</b>
              </div>
            </div>
            {(
              [
                ['작업 기록과 설정 DB', info.database],
                ['Pi 세션 기록', info.transcripts],
                ['봇 전용 작업 폴더', info.staff],
                ['격리 브라우저 프로필', info.profiles],
                ['스냅샷 백업', info.backups],
              ] as const
            ).map(([label, n]) => (
              <Row key={label} title={label}>
                <span className="tabular-value">{bytes(n)}</span>
              </Row>
            ))}
            {info.error && (
              <div className="settings-card-pad">
                <p role="alert" className="error-text">
                  {info.error}
                </p>
              </div>
            )}
          </>
        ) : (
          <div className="settings-card-pad">
            <small>호스트에서 사용량을 계산하고 있습니다…</small>
          </div>
        )}
      </Group>

      {!!info?.history?.length && (
        <Group
          title="큰 대화 기록"
          description="지시와 최종 답변 크기 기준 상위 10개 대화입니다. 내보내기 전 민감한 내용을 확인하세요."
        >
          {info.history.map((row) => (
            <Row
              key={row.id}
              title={state.threads.find((t) => t.id === row.id)?.name ?? '대화'}
              hint={row.count + '건 · ' + bytes(row.bytes)}
            >
              <button className="btn-sm" onClick={() => go('thread', row.id)}>
                대화 보기
              </button>
            </Row>
          ))}
        </Group>
      )}

      <Group
        title="백업 및 복원"
        description="호스트의 backups 폴더에 작업 기록·설정 DB와 Pi 세션을 함께 저장합니다. 프로젝트 원본, 브라우저 프로필, 기기별 설정은 제외됩니다."
      >
        <Choice
          title="자동 백업"
          hint="호스트가 실행 중이며 대기·실행 중인 업무가 없을 때만 생성합니다."
          value={policy.backupDays}
          disabled={busy || pending}
          change={(v) => void save({ backupDays: Number(v) as 0 | 1 | 7 })}
          options={[
            [0, '사용 안 함'],
            [1, '매일'],
            [7, '매주'],
          ]}
        />
        <Row title="수동 백업" hint="백업이 진행되는 동안에는 새 작업을 시작하지 않습니다.">
          <button className="btn-sm" onClick={() => manage('backup')} disabled={pending || !info || info.busy}>
            지금 백업
          </button>
        </Row>
        <Choice
          title="백업 보관 기간"
          hint="기준을 넘겨도 자동 삭제하지 않으며 최신 백업은 항상 보존합니다."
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
              className="btn-sm"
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
              hint="운영 데이터를 덮어쓰지 않고 자동화가 일시 정지된 복사본을 restored 폴더에 만듭니다."
            >
              <button className="btn-sm" onClick={() => manage('restore')} disabled={!selected || pending}>
                복원
              </button>
            </Row>
          </>
        )}
      </Group>

      <Group
        title="대화 내보내기 및 개인정보"
        description="Orbit은 별도 사용 분석 서버로 대화 기록을 전송하지 않습니다. 내보낸 JSON에는 민감한 답변이 포함될 수 있습니다."
      >
        <Choice
          title="대화"
          value={id ?? ''}
          options={state.threads.map((t) => [t.id, t.name])}
          change={choose}
        />
        <Row title="메시지 및 결과" hint="시스템 지침과 인증 설정은 내보내기에서 제외됩니다.">
          <button className="btn-sm" disabled={!id || pending} onClick={() => manage('export')}>
            JSON 내보내기
          </button>
        </Row>
      </Group>

      <p className="storage-note" role="status">
        {pending ? '처리 중…' : note}
      </p>
    </>
  )
}

export function Archived() {
  const { state, go, busy, execute } = useOrbit()
  const archived = state.threads.filter((t) => t.archived)
  const archivedAutos = state.automations.filter((a) => a.archived)
  const trash = state.trash ?? []

  return (
    <>
      <Group
        title="보관한 봇과 대화"
        description="복원해도 연결된 예약 자동화는 일시 정지 상태로 유지됩니다."
      >
        {archived.length ? (
          archived.map((t) => (
            <Row key={t.id} title={t.name} hint={t.kind === 'room' ? '단체방' : t.kind === 'staff' ? '봇' : '세션'}>
              <div className="option-inline">
                <button className="btn-sm plain" onClick={() => go('thread', t.id)}>
                  <Avatar thread={t} />
                  보기
                </button>
                <button
                  className="btn-sm"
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
            </Row>
          ))
        ) : (
          <div className="settings-card-pad">
            <small>보관한 봇이나 대화가 없습니다.</small>
          </div>
        )}
      </Group>

      {archivedAutos.length > 0 && (
        <Group title="보관한 자동화">
          {archivedAutos.map((a) => (
            <Row key={a.id} title={a.name} hint="복원 후 자동화 화면에서 일정을 직접 재개하세요.">
              <button
                className="btn-sm"
                disabled={busy}
                onClick={() => void execute({ type: 'automation.archive', id: a.id, archived: false })}
              >
                복원
              </button>
            </Row>
          ))}
        </Group>
      )}

      <Group title="삭제한 작업 페이지">
        {trash.length ? (
          trash.map((page) => (
            <Row
              key={page.id}
              title={page.name}
              hint={page.project + ' · ' + new Date(page.removed).toLocaleDateString('ko-KR')}
            >
              <div className="option-inline">
                <button
                  className="btn-sm"
                  disabled={busy}
                  onClick={() => void execute({ type: 'trash.restore', id: page.id, revision: page.revision })}
                >
                  복원
                </button>
                <button
                  className="btn-sm danger-btn"
                  disabled={busy}
                  onClick={async () => {
                    if (await askConfirm(page.name + ' 페이지와 모든 항목을 영구 삭제할까요? 되돌릴 수 없습니다.'))
                      void execute({ type: 'trash.purge', id: page.id, revision: page.revision })
                  }}
                >
                  영구 삭제
                </button>
              </div>
            </Row>
          ))
        ) : (
          <div className="settings-card-pad">
            <small>삭제한 작업 페이지가 없습니다.</small>
          </div>
        )}
      </Group>
    </>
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
  const { state, edit } = useOrbit()
  const [id, set] = useState('')
  const project = state.projects.find((p) => p.id === id) ?? state.projects[0]
  return !project ? (
    <Group title="프로젝트 선택">
      <Row title="연결된 프로젝트가 없습니다." hint="폴더를 연결한 뒤 프로젝트별 확장 기능을 설정할 수 있습니다.">
        <button className="btn-sm primary" onClick={() => edit({ kind: 'project' })}>
          프로젝트 추가
        </button>
      </Row>
    </Group>
  ) : (
    <>
      <Group title="대상 프로젝트">
        <Choice
          title="프로젝트"
          options={state.projects.map((p) => [p.id, p.id])}
          value={project.id}
          change={set}
        />
      </Group>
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
      <Group title="설치된 SDK 플러그인">
        {items?.map((item) => (
          <Row
            key={item.id}
            title={item.name + ' · v' + item.version}
            hint={
              item.enabled
                ? item.agentEdit && project.pageAccess === 'edit'
                  ? '사용 중 · 봇 편집 허용'
                  : '사용 중 · 봇 편집 안 함'
                : '사용 중지됨'
            }
          >
            <button
              className="btn-sm"
              disabled={busy}
              onClick={async () => {
                if (
                  !await askConfirm(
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
        {items?.length === 0 && (
          <div className="settings-card-pad">
            <small>이 프로젝트에 설치한 SDK 플러그인이 없습니다.</small>
          </div>
        )}
        {error && (
          <div className="settings-card-pad">
            <p role="alert" className="error-text">
              {error}
            </p>
          </div>
        )}
        <Row title="프로젝트 도구 및 작업 페이지 권한" hint="프로젝트를 열고 오른쪽 위 설정에서 변경할 수 있습니다.">
          <button className="btn-sm" onClick={() => go('project', project.id)}>
            <CheckCircle2 />
            프로젝트 열기
          </button>
        </Row>
      </Group>

      <Group title="플러그인 패키지 미리보기 및 설치">
        <div className="settings-card-pad">
          <PackagePreview project={project.id} installed={reload} />
        </div>
      </Group>
    </>
  )
}

export function Plugins() {
  return <SelectProject>{(project) => <InstalledPlugins project={project} />}</SelectProject>
}
