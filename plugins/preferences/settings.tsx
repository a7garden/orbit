import { useLayoutEffect, useRef, useState } from 'react'
import {
  Search,
  Pencil,
  Plus,
  SlidersHorizontal,
  Palette,
  MessageSquare,
  Bell,
  Keyboard,
  PanelTop,
  BrainCircuit,
  Users,
  BookOpen,
  Wrench,
  Clock3,
  Globe,
  SquareTerminal,
  Blocks,
  Laptop,
  ShieldCheck,
  Database,
  Archive,
  Activity,
  ChevronLeft,
  Info,
} from 'lucide-react'
import { useOrbit } from '../../web/ui.tsx'
import {
  Display,
  ChatOptions,
  Keyboard as KeyboardOptions,
  NotificationsPage,
  TerminalOptions,
} from './personal.tsx'
import { Sessions, PiOptions, Execution, Security, AutomationOptions } from './execution.tsx'
import {
  General,
  Diagnostics,
  Connection,
  StoragePage,
  Archived,
  BrowserOptions,
  Plugins,
} from './system.tsx'
import { Integrations } from './integrations.tsx'

import { matchFields, normalize } from './search.ts'
import { commands, eventNames } from '../../web/preferences.ts'
const items = [
  ['일반', 'general', '일반', SlidersHorizontal, General, '시작 안내 실행 환경 전체 검색 사용량'],
  [
    '일반',
    'appearance',
    '화면 및 테마',
    Palette,
    Display,
    '다크 라이트 사이드바 프로젝트 표시 배율 확대 축소 간격 대비 애니메이션 글꼴 텍스트 효과 줄이기 좁게 숨기기',
  ],
  [
    '일반',
    'chat',
    '채팅 및 입력',
    MessageSquare,
    ChatOptions,
    '메시지 전송 키 Enter 글꼴 코드 크기 줄 높이 너비 스크롤 자동 수정 맞춤법 빠른 명령 프롬프트 템플릿 Git 브랜치 폴더 프로젝트 진행 내역 최신 따라가기',
  ],
  [
    '일반',
    'notifications',
    '알림',
    Bell,
    NotificationsPage,
    '방해금지 방해 금지 시간 테스트 소리 알림음 완료 실패 승인 미리보기 Dock 한도 디스크 자동화',
  ],
  [
    '일반',
    'keyboard',
    '키보드 단축키',
    Keyboard,
    KeyboardOptions,
    '키 바인딩 바로가기 충돌 빠른 이동 초기화',
  ],
  [
    'AI 및 작업',
    'sessions',
    '세션 및 실행 방식',
    PanelTop,
    Sessions,
    '열기 채팅 터미널 CLI 대화 시작 복원 마지막 최근 프로젝트 봇 자동 이름 닫기 매번 선택 첫 메시지',
  ],
  [
    'AI 및 작업',
    'agent',
    'Pi 및 모델',
    BrainCircuit,
    PiOptions,
    'Pi와 대화 Intelligence UI 토큰 계정 한도 자동 이어가기 추론 모델 선택 사용량',
  ],
  [
    'AI 및 작업',
    'execution',
    '봇 및 작업 위임',
    Users,
    Execution,
    '병렬 동시 실행 깊이 대기열 워커 유휴 절전 잠자기 Mac 유지 시간',
  ],
  ['AI 및 작업', 'rules', '지침과 규칙', BookOpen, null, '공유 규칙 전체 지침 프롬프트'],
  ['AI 및 작업', 'skills', '스킬 및 MCP', Wrench, Integrations, '서버 연결 도구 권한 skill 목록'],
  ['AI 및 작업', 'automation', '자동화', Clock3, AutomationOptions, '실행 전 승인 일정 예약'],
  [
    '도구',
    'browser',
    '브라우저',
    Globe,
    BrowserOptions,
    'Chrome 시작 홈페이지 검색 엔진 링크 백그라운드 확대 권한 제어 사이트 차단 쿠키 삭제 프로필',
  ],
  [
    '도구',
    'terminal',
    '터미널',
    SquareTerminal,
    TerminalOptions,
    '글꼴 커서 복사 붙여넣기 스크롤 기록 Option Alt Ghostty Kitty 단어 구분 문자 우클릭 입력 줄 높이 최대 연결 수 들여쓰기 굵은 글자 색상 대비 찾기',
  ],
  ['도구', 'plugins', '플러그인', Blocks, Plugins, '설치 SDK 사용 중지 복구 권한'],
  ['시스템', 'connection', '연결 및 기기', Laptop, Connection, 'Tailscale 원격 주소 다른 기기 호스트'],
  [
    '시스템',
    'access',
    '권한 및 보안',
    ShieldCheck,
    Security,
    'Mac 권한 앱 제어 Cua Driver 손쉬운 사용 화면 기록 승인 코딩 도구 작업 페이지 접근',
  ],
  [
    '시스템',
    'storage',
    '데이터 및 백업',
    Database,
    StoragePage,
    '저장공간 디스크 용량 자동 백업 수동 복원 대화 내보내기 JSON',
  ],
  ['시스템', 'archived', '보관함', Archive, Archived, '삭제 복원 봇 단체방 세션'],
  [
    '시스템',
    'diagnostics',
    '고급 및 진단',
    Activity,
    Diagnostics,
    '오류 호스트 상태 점검 연결 복구 업데이트 최근 실패',
  ],
  ['Orbit', 'about', 'Orbit 정보', Info, About, '업데이트 버전 시작 안내'],
] as const
function About() {
  const { state, go } = useOrbit()
  return (
    <section>
      <h2>orbit {state.release?.version ?? '개발 빌드'}</h2>
      <p className="hint">{state.release?.revision || '배포 정보가 없는 로컬 빌드입니다.'}</p>
      <button onClick={() => go('settings', 'diagnostics')}>실행 환경과 업데이트 확인</button>{' '}
      <button onClick={() => go('setup')}>시작 안내</button>
    </section>
  )
}
export function Settings() {
  const { state, edit, execute, busy, current, go } = useOrbit()
  const [value, set] = useState(state.global)
  const [saved, mark] = useState(false)
  const [query, search] = useState('')
  const [mobileMenu, menu] = useState(!current)
  const [, , tab, , Content] = items.find(([, k]) => k === current) ?? items[0]
  const detail = useRef<HTMLElement>(null)
  const [highlight, highlightTerm] = useState('')
  useLayoutEffect(() => {
    if (detail.current) detail.current.scrollTop = 0
    menu(!current)
  }, [current])
  useLayoutEffect(() => {
    if (!highlight || mobileMenu || !detail.current) return
    const rows = [
      ...detail.current.querySelectorAll<HTMLElement>('.option-row,h2,summary,label,button'),
    ].filter((el) => !!el.getClientRects().length)
    const q = normalize(highlight)
    const row =
      rows.find((el) => normalize(el.querySelector('b')?.innerText ?? el.innerText) === q) ??
      rows.find((el) => normalize(el.innerText).includes(q))
    if (!row) return
    row.scrollIntoView({ block: 'center' })
    row.classList.add('setting-hit')
    const timer = window.setTimeout(() => row.classList.remove('setting-hit'), 2400)
    return () => {
      clearTimeout(timer)
      row.classList.remove('setting-hit')
    }
  }, [highlight, current, mobileMenu])
  useLayoutEffect(() => {
    function focus() {
      menu(true)
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>('#settings-query')?.focus())
    }
    window.addEventListener('orbit-search-settings', focus)
    return () => window.removeEventListener('orbit-search-settings', focus)
  }, [])
  const words = query.trim().toLowerCase().split(/\s+/)
  const hits = new Map(
    items.map(([, key, title]) => [
      key,
      matchFields(
        key,
        title,
        query,
        key === 'keyboard'
          ? Object.values(commands).map((x) => x[0])
          : key === 'notifications'
            ? Object.values(eventNames)
            : [],
      ),
    ]),
  )
  const filtered = items
    .filter(
      ([g, k, t, , , hints]) =>
        hits.get(k)?.length ||
        words.every((q) => normalize([g, k, t, hints].join(' ')).includes(normalize(q))),
    )
    .sort((a, b) => Number(!!hits.get(b[1])?.length) - Number(!!hits.get(a[1])?.length))
  function select(id: (typeof items)[number][1], field?: string) {
    highlightTerm(field ?? hits.get(id)?.[0] ?? query.trim())
    search('')
    menu(false)
    go('settings', id)
  }
  return (
    <div className={'preferences settings-layout' + (mobileMenu ? ' menu-visible' : '')}>
      <nav className="settings-nav" aria-label="설정 항목">
        <h1>설정</h1>
        <label className="query">
          <Search />
          <input
            id="settings-query"
            type="search"
            value={query}
            onChange={(e) => search(e.target.value)}
            aria-label="설정 검색"
            placeholder="설정 검색"
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Enter' && filtered.length) select(filtered[0][1])
              if (e.key === 'Escape') search('')
            }}
          />
        </label>
        <div className="category-scroll">
          {filtered.map(([group, key, title, Icon, , hints], i) => (
            <div key={key}>
              {filtered[i - 1]?.[0] !== group && <h3>{group === '일반' ? '사용자 환경' : group}</h3>}
              <button
                className="plain"
                aria-current={title === tab ? 'page' : undefined}
                onClick={() => select(key)}
              >
                <Icon />
                {title}
              </button>
              {query &&
                hits.get(key)?.map((field) => (
                  <button className="plain setting-result" key={field} onClick={() => select(key, field)}>
                    {field}
                  </button>
                ))}
            </div>
          ))}
          {!filtered.length && <p className="hint">일치하는 설정이 없습니다.</p>}
        </div>
      </nav>
      <article className="settings-body" ref={detail}>
        <div className="settings-inner">
          <header className="heading">
            <button className="plain back-categories" onClick={() => menu(true)}>
              <ChevronLeft />
              설정
            </button>
            <h1>{tab}</h1>
          </header>
          {Content && <Content key={tab} />}
          <section hidden={tab !== '지침과 규칙'}>
            <h2>전체 지침</h2>
            <label>
              <small>모든 봇과 프로젝트의 새 요청에 적용합니다. 도구 권한을 부여하지는 않습니다.</small>
              <textarea
                rows={5}
                maxLength={12000}
                aria-label="전체 지침"
                value={value}
                onChange={(e) => {
                  set(e.target.value)
                  mark(false)
                }}
              />
            </label>
            <div className="actions">
              {saved && <small role="status">저장했습니다.</small>}
              <button
                className="primary"
                disabled={busy || state.global === value.trim()}
                onClick={async () => {
                  if (await execute({ type: 'global.save', instructions: value })) mark(true)
                }}
              >
                저장
              </button>
            </div>
          </section>
          <section hidden={tab !== '지침과 규칙'}>
            <div className="subhead">
              <h2>공유 규칙</h2>
              <button onClick={() => edit({ kind: 'pack' })}>
                <Plus />
                규칙 추가
              </button>
            </div>
            <p className="hint">서로 다른 그룹에서도 프로젝트 설정에서 같은 규칙을 선택할 수 있습니다.</p>
            {state.packs.length ? (
              state.packs.map((pack) => (
                <button
                  className="link-row"
                  key={pack.id}
                  onClick={() => edit({ kind: 'pack', pack: pack.id })}
                >
                  <span>{pack.id}</span>
                  <Pencil />
                </button>
              ))
            ) : (
              <div className="inline-empty">
                <p>등록된 공유 규칙이 없습니다.</p>
                <button className="primary" onClick={() => edit({ kind: 'pack' })}>
                  <Plus />첫 공유 규칙 만들기
                </button>
              </div>
            )}
          </section>
        </div>
      </article>
    </div>
  )
}
