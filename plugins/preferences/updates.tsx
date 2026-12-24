import { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  ArrowUpCircle,
  CheckCircle2,
  Clock3,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
} from 'lucide-react'
import { useOrbit } from '../../web/ui.tsx'
import { useClientUpdate } from '../../web/update.tsx'
import { configure, useDevice } from '../../web/preferences.ts'
import { mac, windowsApp } from '../../web/device.tsx'
import { CopyCommand, Group, NavRow, Row, Segmented } from './controls.tsx'

const headers = { 'X-Orbit-Client': '1' }

export type HostConnectionsInfo = {
  machine: string
  clients: { kind: string; remote: boolean; since: number }[]
  updater?: { enrolled: boolean; agentInstalled: boolean }
  update?: {
    status: string
    checkedAt: number
    target?: string
    candidate?: { version: string; revision: string }
    rejected?: { revision: string; reason: string }
  }
}

export type RolloutGateInfo = {
  mode: string
  release?: { version: string; revision: string }
  held: boolean
  panels: number
  working: boolean
}

const statusMap: Record<
  string,
  { label: string; tone: 'ok' | 'info' | 'warn' | 'err' | 'muted'; detail: string }
> = {
  current: {
    label: '최신 상태',
    tone: 'ok',
    detail: '설치된 호스트와 원격 main 브랜치가 일치합니다.',
  },
  deployed: {
    label: '업데이트 적용됨',
    tone: 'ok',
    detail: '검증을 마친 최신 빌드로 호스트와 앱이 교체되었습니다.',
  },
  enrolled: {
    label: '자동 배포 활성',
    tone: 'ok',
    detail: '백그라운드 업데이트 점검이 등록되어 약 2분마다 확인합니다.',
  },
  building: {
    label: '빌드 및 검증 중',
    tone: 'info',
    detail: '새 커밋을 격리 환경에서 빌드하고 타입·단위·SDK 검증을 실행하고 있습니다.',
  },
  'building-bootstrap': {
    label: '초기 배포 빌드 중',
    tone: 'info',
    detail: '최초 자동 배포용 번들을 빌드하고 검증하고 있습니다.',
  },
  'already-checking': {
    label: '점검 진행 중',
    tone: 'info',
    detail: '백그라운드 업데이트 에이전트가 현재 점검을 수행하고 있습니다.',
  },
  'waiting-for-idle': {
    label: '유휴 상태 대기 중',
    tone: 'warn',
    detail: '새 빌드가 준비되었으며 실행 중인 작업이나 터미널·브라우저가 끝나면 교체합니다.',
  },
  'waiting-for-local-main': {
    label: '로컬 통합 대기',
    tone: 'warn',
    detail: '원격에 새 커밋이 있으나 이 Mac의 로컬 main 브랜치 통합을 기다리고 있습니다.',
  },
  'waiting-for-main': {
    label: '원격 브랜치 확인 대기',
    tone: 'warn',
    detail: '원격 저장소의 main 브랜치를 확인하고 있습니다.',
  },
  'main-moved': {
    label: '다음 주기에 재확인',
    tone: 'warn',
    detail: '검증 중 main 브랜치가 변경되어 다음 점검 주기에 최신 커밋으로 다시 확인합니다.',
  },
  'gitea-unavailable': {
    label: '원격 연결 확인 필요',
    tone: 'err',
    detail: '개인 Gitea 원격 저장소에 연결하지 못했습니다. 네트워크와 Git 인증을 확인하세요.',
  },
  'low-space': {
    label: '저장공간 부족',
    tone: 'err',
    detail: '안전한 빌드와 백업을 위해 최소 5 GiB 이상의 여유 공간이 필요합니다.',
  },
  'divergent-history': {
    label: '브랜치 이력 불일치',
    tone: 'err',
    detail: '설치된 버전에서 fast-forward할 수 없는 이력이 감지되어 자동 교체를 보류했습니다.',
  },
  recovered: {
    label: '이전 버전으로 복구됨',
    tone: 'warn',
    detail: '교체 점검 중 문제가 감지되어 직전 정상 세대로 자동 복구했습니다.',
  },
  'not-enrolled': {
    label: '수동 관리',
    tone: 'muted',
    detail: '자동 배포가 등록되지 않았습니다.',
  },
  'update-error': {
    label: '점검 오류',
    tone: 'err',
    detail: '업데이트 점검 또는 빌드 검증 중 오류가 발생했습니다.',
  },
}

export function useHostUpdateStatus() {
  const [connections, setConnections] = useState<HostConnectionsInfo>()
  const [rollout, setRollout] = useState<RolloutGateInfo>()
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    setChecking(true)
    setError('')
    try {
      const [connRes, depRes] = await Promise.all([
        fetch('/api/connections', { headers }),
        fetch('/api/deployment', { headers }),
      ])
      if (!connRes.ok || !depRes.ok) throw new Error()
      const [connData, depData] = (await Promise.all([connRes.json(), depRes.json()])) as [
        HostConnectionsInfo,
        RolloutGateInfo,
      ]
      setConnections(connData)
      setRollout(depData)
    } catch {
      setError('호스트 상태를 읽지 못했습니다.')
    } finally {
      setChecking(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return { connections, rollout, checking, error, refresh }
}

function formatCheckedTime(ms: number) {
  return new Date(ms).toLocaleString('ko-KR', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function UpdateManagementCard(props: { detailed?: boolean }) {
  const { state } = useOrbit()
  if (windowsApp) return <WindowsUpdates />
  if (state.tools?.platform === 'win32')
    return (
      <Group title="업데이트 및 버전 관리">
        <p>Windows 앱의 트레이 메뉴에서 확인하세요. 소스 실행 시 직접 빌드하세요.</p>
      </Group>
    )
  return <HostUpdateManagementCard {...props} />
}

function HostUpdateManagementCard({ detailed = false }: { detailed?: boolean }) {
  const { state } = useOrbit()
  const device = useDevice()
  const clientUpdate = useClientUpdate()
  const { connections, rollout, checking, error, refresh } = useHostUpdateStatus()
  const [showPipeline, setShowPipeline] = useState(detailed)

  const version = state.release?.version
  const revision = state.release?.revision
  const reported = connections?.update
  const updater = connections?.updater
  const isPreview = state.mode === 'preview'
  const isInstalled = !!state.release && !isPreview

  const mapped = reported
    ? (statusMap[reported.status] ?? {
        label: '검증 실패 · ' + reported.status,
        tone: 'err' as const,
        detail: `빌드 또는 검증 단계(${reported.status})에서 중단되었습니다. 수정 커밋 후 다시 점검합니다.`,
      })
    : undefined

  let badgeLabel = '로컬 개발 빌드'
  let badgeTone: 'ok' | 'info' | 'warn' | 'err' | 'muted' = 'muted'
  let statusLine = '설치된 호스트 환경에서 약 2분 간격으로 자동 배포를 관리합니다.'

  if (clientUpdate?.pending) {
    badgeTone = clientUpdate.failed ? 'warn' : 'info'
    badgeLabel = clientUpdate.locked ? '재시작 중' : '새 버전 준비됨'
    statusLine = clientUpdate.locked
      ? '새 버전으로 창을 다시 여는 중입니다…'
      : clientUpdate.failed
        ? '자동 재시작을 완료하지 못했습니다. 앱을 다시 열어 새 버전을 적용하세요.'
        : clientUpdate.draft
          ? '호스트 업데이트 완료 · 작성 중인 메시지 초안을 보내거나 비우면 적용할 수 있습니다.'
          : '호스트가 새 버전으로 업데이트되었습니다. 지금 다시 열어 적용할 수 있습니다.'
  } else if (rollout?.held) {
    badgeTone = 'info'
    badgeLabel = '버전 전환 중'
    statusLine = '호스트를 새 버전으로 교체하고 있습니다.'
  } else if (isPreview) {
    badgeTone = 'muted'
    badgeLabel = '미리보기 환경'
    statusLine = '미리보기에서는 자동 업데이트를 실행하지 않습니다.'
  } else if (mapped && reported) {
    badgeTone = mapped.tone
    badgeLabel = mapped.label
    statusLine = `${mapped.detail} (마지막 점검 · ${formatCheckedTime(reported.checkedAt)})`
  } else if (isInstalled) {
    if (updater?.enrolled) {
      badgeTone = updater.agentInstalled ? 'ok' : 'warn'
      badgeLabel = updater.agentInstalled ? '자동 배포 대기' : '자동 점검 설정 확인 필요'
      statusLine = updater.agentInstalled
        ? '자동 배포가 등록되어 있습니다. 첫 점검 기록을 기다리고 있습니다.'
        : '자동 배포는 등록됐지만 LaunchAgent 설정 파일이 없습니다.'
    } else {
      badgeTone = 'muted'
      badgeLabel = '수동 업데이트'
      statusLine = '이 호스트에 자동 배포가 아직 등록되지 않았습니다.'
    }
  }

  if (!clientUpdate?.pending && !connections && isInstalled) {
    badgeTone = error ? 'warn' : 'muted'
    badgeLabel = error ? '상태 확인 실패' : '확인 중'
    statusLine = error || '호스트에서 최근 점검 결과를 읽고 있습니다.'
  } else if (error) {
    statusLine += ' ' + error
  }

  const gateSummary = !isInstalled
    ? '해당 없음'
    : rollout
      ? rollout.held
        ? '교체 잠금 활성'
        : rollout.working || rollout.panels > 0
          ? [rollout.working ? '작업 실행 중' : '', rollout.panels > 0 ? `열린 패널 ${rollout.panels}개` : '']
              .filter(Boolean)
              .join(' · ') + ' (유휴 시 교체)'
          : '유휴 상태'
      : '확인 중…'

  return (
    <Group
      title="업데이트 및 버전 관리"
      description={
        detailed ? '호스트의 배포 상태를 확인하고 이 기기에서 새 버전을 적용할 시점을 정합니다.' : undefined
      }
    >
      <div className="update-hero-row" data-settings-row="">
        <div className="update-app-tile">
          <img src="/axis.svg" alt="" />
        </div>
        <div className="update-hero-main">
          <div className="update-title-row">
            <b>orbit {version}</b>
            <code className="rev-chip">
              {revision ? revision.slice(0, 8) : isPreview ? 'preview' : 'dev'}
            </code>
            <span className={'update-pill tone-' + badgeTone}>
              {badgeTone === 'ok' ? (
                <CheckCircle2 />
              ) : badgeTone === 'info' ? (
                <ArrowUpCircle />
              ) : badgeTone === 'err' || badgeTone === 'warn' ? (
                <TriangleAlert />
              ) : (
                <Clock3 />
              )}
              {badgeLabel}
            </span>
          </div>
          <p className="update-status-text" role="status">
            {statusLine}
            {!detailed && (
              <>
                {' · '}
                <button
                  type="button"
                  className="plain update-detail-toggle"
                  aria-expanded={showPipeline}
                  onClick={() => setShowPipeline((v) => !v)}
                >
                  {showPipeline ? '세부 정보 접기' : '세부 정보'}
                </button>
              </>
            )}
          </p>
        </div>
        <div className="update-hero-actions">
          {clientUpdate?.pending && !clientUpdate.locked && !clientUpdate.failed ? (
            <button
              type="button"
              className="primary btn-sm"
              disabled={clientUpdate.draft}
              onClick={clientUpdate.applyNow}
            >
              지금 적용
            </button>
          ) : (
            <button type="button" className="btn-sm" disabled={checking} onClick={() => void refresh()}>
              <RefreshCw className={checking ? 'spin' : ''} aria-hidden />
              상태 확인
            </button>
          )}
        </div>
      </div>

      {showPipeline && (
        <div className="update-details-drawer" data-settings-row="">
          <div className="update-kv-grid">
            <div>
              <span>클라이언트</span>
              <b>{mac ? 'Mac 앱' : '웹 클라이언트'}</b>
            </div>
            <div>
              <span>자동 배포 등록</span>
              <b>
                {isPreview
                  ? '미리보기 제외'
                  : !isInstalled
                    ? '해당 없음'
                    : !updater
                      ? error
                        ? '확인 실패'
                        : '확인 중'
                      : updater.enrolled
                        ? updater.agentInstalled
                          ? '등록됨 (설정 주기 2분)'
                          : '등록됨 (설정 파일 없음)'
                        : '미등록'}
              </b>
            </div>
            <div>
              <span>교체 가능 상태</span>
              <b>{gateSummary}</b>
            </div>
            <div>
              <span>대상 커밋</span>
              <b>
                {reported?.candidate
                  ? `${reported.candidate.version} (${reported.candidate.revision.slice(0, 8)}) 준비됨`
                  : reported?.target
                    ? reported.target.slice(0, 8)
                    : revision
                      ? revision.slice(0, 8)
                      : '로컬 소스'}
              </b>
            </div>
          </div>
          {reported?.rejected && (
            <p className="update-alert-note" role="alert">
              최근 보류된 커밋: <code>{reported.rejected.revision.slice(0, 8)}</code> (
              {reported.rejected.reason}) — 수정 커밋을 푸시하거나 <code>orbit update</code>로 다시 점검할 수
              있습니다.
            </p>
          )}
          <div className="update-cli-bar">
            <span>호스트 터미널 명령</span>
            <div className="update-cli-chips">
              <CopyCommand command="orbit updates" label="최근 점검 결과 조회" />
              <CopyCommand command="orbit update" label="즉시 업데이트 점검" />
              {detailed && <CopyCommand command="orbit doctor" label="실행 환경 진단" />}
            </div>
          </div>
        </div>
      )}

      <Segmented
        title="업데이트 후 앱 다시 열기"
        hint={
          device.deferReload
            ? '호스트는 백그라운드에서 갱신하고, 이 기기의 창과 Mac 앱은 ‘지금 적용’을 누를 때 다시 엽니다.'
            : '작성 중인 초안이나 열린 터미널·브라우저가 없을 때 새 버전으로 자동 전환합니다.'
        }
        value={device.deferReload ? 'manual' : 'auto'}
        options={[
          ['auto', '자동 적용'],
          ['manual', '직접 선택'],
        ]}
        change={(mode) => configure({ deferReload: mode === 'manual' })}
      />

      {detailed && (
        <Row
          title="배포 전 검증과 복구"
          hint="이 Mac의 로컬 main과 개인 Gitea의 main이 일치하고 타입·단위·SDK·패키지 검증을 통과한 빌드만 적용합니다. 교체 전 앱·호스트·DB 사본을 최대 두 세대까지 보존합니다."
        >
          <span className="settings-meta-badge">
            <ShieldCheck />
            2세대 보존
          </span>
        </Row>
      )}
    </Group>
  )
}

function WindowsUpdates() {
  const [status, setStatus] = useState('시작할 때와 6시간마다 GitHub 릴리스를 확인합니다.')
  return (
    <Group title="업데이트 및 버전 관리">
      <Row title={'Orbit Windows ' + windowsApp?.version} hint={status}>
        <button
          type="button"
          onClick={async () => {
            setStatus('확인 중…')
            try {
              setStatus(await windowsApp!.update())
            } catch {
              setStatus('다시 확인해 주세요.')
            }
          }}
        >
          업데이트 확인
        </button>
      </Row>
    </Group>
  )
}
export function AboutSection() {
  const { state, go } = useOrbit()
  const modeLabel =
    state.mode === 'pi' ? '로컬 Pi 연결됨' : state.mode === 'preview' ? '미리보기 모드' : '관리 전용 모드'
  return (
    <>
      <UpdateManagementCard />
      <Group title="실행 정보 및 안내">
        <Row
          title="현재 실행 모드"
          hint={
            state.release
              ? `빌드 리비전 ${state.release.revision}`
              : '배포 메타데이터가 없는 로컬 빌드 또는 미리보기입니다.'
          }
        >
          <span className="settings-meta-badge">{modeLabel}</span>
        </Row>
        <NavRow
          icon={<Activity />}
          title="고급 및 진단"
          hint="호스트 연결 상태, 자동 배포 파이프라인, 최근 작업 오류를 점검합니다."
          onClick={() => go('settings', 'diagnostics')}
        />
        <NavRow
          icon={<Sparkles />}
          title="시작 안내"
          hint="화면 모드, 기본 대화 엔진, 앱 제어 도구 설정 안내를 다시 봅니다."
          onClick={() => go('setup')}
        />
      </Group>
    </>
  )
}
