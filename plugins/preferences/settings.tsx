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
  ChevronRight,
  ArrowLeft,
  Info,
  X,
} from 'lucide-react'
import { watchEdges } from '../../web/scrollbars.ts'
import { Icon, useOrbit } from '../../web/ui.tsx'
import { OrbitBrand } from '../../web/orbit-brand.tsx'
import { useNativeGrip } from '../../web/chrome.tsx'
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
import { Group } from './controls.tsx'
import { AboutSection } from './updates.tsx'
import { matchFields, normalize } from './search.ts'
import { commands, eventNames } from '../../web/preferences.ts'

const items = [
  [
    '일반',
    'general',
    '일반',
    SlidersHorizontal,
    General,
    '시작 안내 실행 환경 전체 검색 사용량 업데이트 자동 업데이트 버전',
    '업데이트 상태, 기본 작업 환경과 주요 바로가기를 확인합니다.',
  ],
  [
    '일반',
    'appearance',
    '모양 및 테마',
    Palette,
    Display,
    '다크 라이트 사이드바 프로젝트 표시 배율 확대 축소 간격 대비 애니메이션 글꼴 텍스트 효과 줄이기 좁게 숨기기',
    '이 기기에 적용할 테마, 글꼴, 화면 배율과 사이드바 구성을 조정합니다.',
  ],
  [
    '일반',
    'chat',
    '채팅 및 입력',
    MessageSquare,
    ChatOptions,
    '메시지 전송 키 Enter 글꼴 코드 크기 줄 높이 너비 스크롤 자동 수정 맞춤법 빠른 명령 프롬프트 템플릿 Git 브랜치 폴더 프로젝트 진행 내역 최신 따라가기',
    '대화 입력 방식, 읽기 타이포그래피, 자주 쓰는 빠른 명령을 관리합니다.',
  ],
  [
    '일반',
    'notifications',
    '알림',
    Bell,
    NotificationsPage,
    '방해금지 방해 금지 시간 테스트 소리 알림음 완료 실패 승인 미리보기 Dock 한도 디스크 자동화',
    '이 기기에서 받을 작업 알림 조건과 방해금지 시간을 설정합니다.',
  ],
  [
    '일반',
    'keyboard',
    '키보드 단축키',
    Keyboard,
    KeyboardOptions,
    '키 바인딩 바로가기 충돌 빠른 이동 초기화',
    '자주 쓰는 화면 전환과 작업 명령의 단축키를 기기별로 지정합니다.',
  ],
  [
    'AI 및 작업',
    'sessions',
    '세션 및 실행 방식',
    PanelTop,
    Sessions,
    '열기 채팅 터미널 CLI 대화 시작 복원 마지막 최근 프로젝트 봇 자동 이름 닫기 매번 선택 첫 메시지',
    '새 대화의 기본 엔진, 화면 열기 방식과 프로젝트·대화별 예외를 정합니다.',
  ],
  [
    'AI 및 작업',
    'agent',
    'Pi 및 모델',
    BrainCircuit,
    PiOptions,
    'Pi와 대화 Intelligence UI 토큰 계정 한도 자동 이어가기 추론 모델 선택 사용량',
    '호스트의 기본 Pi 모델, Intelligence UI 및 한도 도달 후 자동 재개를 관리합니다.',
  ],
  [
    'AI 및 작업',
    'execution',
    '봇 및 작업 위임',
    Users,
    Execution,
    '병렬 동시 실행 깊이 대기열 워커 유휴 절전 잠자기 Mac 유지 시간',
    '동시 실행 수, 봇 간 작업 위임 단계와 유휴 워커 정리 정책을 설정합니다.',
  ],
  [
    'AI 및 작업',
    'rules',
    '지침과 규칙',
    BookOpen,
    null,
    '공유 규칙 전체 지침 프롬프트',
    '모든 대화에 적용할 공통 지침과 프로젝트에서 재사용할 규칙 묶음을 편집합니다.',
  ],
  [
    'AI 및 작업',
    'skills',
    '스킬 및 MCP',
    Wrench,
    Integrations,
    '서버 연결 도구 권한 skill 목록',
    'Pi에 등록된 스킬·프롬프트와 프로젝트별 로컬 MCP 서버 노출 범위를 검토합니다.',
  ],
  [
    'AI 및 작업',
    'automation',
    '자동화',
    Clock3,
    AutomationOptions,
    '실행 전 승인 일정 예약',
    '예약 업무의 실행 전 승인 정책과 등록된 자동화 일정을 확인합니다.',
  ],
  [
    '도구',
    'browser',
    '브라우저',
    Globe,
    BrowserOptions,
    'Chrome 시작 홈페이지 기본 검색 엔진 Google 구글 네이버 Naver DuckDuckGo Bing Brave 주소창 링크 백그라운드 확대 권한 제어 사이트 차단 쿠키 삭제 프로필',
    '격리된 내장 Chrome 프로필의 기본 동작과 사이트별 봇 제어 차단을 관리합니다.',
  ],
  [
    '도구',
    'terminal',
    '터미널',
    SquareTerminal,
    TerminalOptions,
    '글꼴 커서 복사 붙여넣기 스크롤 기록 Option Alt Ghostty Kitty Herdr Starship 프롬프트 셸 단어 구분 문자 우클릭 입력 줄 높이 최대 연결 수 들여쓰기 굵은 글자 색상 대비 찾기',
    '내장 터미널의 글꼴·색상 프로필과 입력·복사 동작을 설정합니다.',
  ],
  [
    '도구',
    'plugins',
    '플러그인',
    Blocks,
    Plugins,
    '설치 SDK 사용 중지 복구 권한 작업 페이지 도구 버전',
    '프로젝트별로 앱을 설치하고 버전과 봇 권한을 관리합니다.',
  ],
  [
    '시스템',
    'connection',
    '연결 및 기기',
    Laptop,
    Connection,
    'Tailscale 원격 주소 다른 기기 호스트',
    '현재 호스트에 연결된 창과 원격 접속 주소를 확인합니다.',
  ],
  [
    '시스템',
    'access',
    '권한 및 보안',
    ShieldCheck,
    Security,
    'Windows Mac 권한 앱 제어 Cua Driver 손쉬운 사용 화면 기록 승인 코딩 도구 작업 페이지 접근',
    '코딩 도구 허용 범위와 앱 제어를 위한 시스템 권한을 관리합니다.',
  ],
  [
    '시스템',
    'storage',
    '데이터 및 백업',
    Database,
    StoragePage,
    '저장공간 디스크 용량 자동 백업 수동 복원 대화 내보내기 JSON',
    '호스트 저장공간 사용량, 정기 백업·복원과 대화 내보내기를 관리합니다.',
  ],
  [
    '시스템',
    'archived',
    '보관함',
    Archive,
    Archived,
    '삭제 복원 봇 단체방 세션',
    '보관한 봇·단체방·세션과 삭제한 작업 페이지를 복원하거나 정리합니다.',
  ],
  [
    '시스템',
    'diagnostics',
    '고급 및 진단',
    Activity,
    Diagnostics,
    '오류 호스트 상태 점검 연결 복구 업데이트 자동 배포 최근 실패',
    '실행 환경과 자동 배포 상태, 최근 실패 기록을 확인합니다.',
  ],
  [
    'Orbit',
    'about',
    'Orbit 정보',
    Info,
    AboutSection,
    '업데이트 버전 시작 안내 리비전',
    '현재 설치된 Orbit 버전과 업데이트 상태, 시작 안내를 확인합니다.',
  ],
] as const

export function Settings() {
  const { state, sheet, edit, execute, busy, current, go, closeSettings } = useOrbit()
  const [value, set] = useState(state.global)
  const [saved, mark] = useState(false)
  const [query, search] = useState('')
  const [mobileMenu, menu] = useState(!current)
  const [scrolled, setScrolled] = useState(false)
  const activeEntry = items.find(([, k]) => k === current) ?? items[0]
  const [activeGroup, activeKey, tab, , Content, , pageDesc] = activeEntry
  const detail = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => watchEdges(detail.current), [])
  const drag = useRef<HTMLSpanElement>(null)
  const [highlight, highlightTerm] = useState('')

  useNativeGrip(drag, !sheet)

  const exitSettings = () => {
    if (closeSettings) closeSettings()
    else go('inbox')
  }

  useLayoutEffect(() => {
    if (detail.current) {
      detail.current.scrollTop = 0
      setScrolled(false)
    }
    menu(!current)
  }, [current])

  useLayoutEffect(() => {
    if (!highlight || mobileMenu || !detail.current) return
    const rows = [
      ...detail.current.querySelectorAll<HTMLElement>('.option-row,.update-hero-row,h2,summary,label,button'),
    ].filter((el) => !!el.getClientRects().length)
    const q = normalize(highlight)
    const row =
      rows.find((el) => normalize(el.querySelector('b')?.innerText ?? el.innerText) === q) ??
      rows.find((el) => normalize(el.innerText).includes(q))
    if (!row) return
    row.scrollIntoView({ block: 'center' })
    row.classList.add('setting-hit')
    const timer = window.setTimeout(() => row.classList.remove('setting-hit'), 2600)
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

  const trimmedQuery = query.trim()
  const words = trimmedQuery.toLowerCase().split(/\s+/).filter(Boolean)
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
        !words.length ||
        hits.get(k)?.length ||
        words.every((q) => normalize([g, k, t, hints].join(' ')).includes(normalize(q))),
    )
    .sort((a, b) => Number(!!hits.get(b[1])?.length) - Number(!!hits.get(a[1])?.length))

  const flatResults = trimmedQuery
    ? filtered.flatMap(([group, key, title, Symbol]) => {
        const matched = hits.get(key) ?? []
        if (matched.length)
          return matched.map((field) => ({
            id: `${key}:${field}`,
            key,
            title,
            group: group === '일반' ? '사용자 환경' : group,
            field,
            Symbol,
          }))
        return [
          {
            id: `${key}:page`,
            key,
            title,
            group: group === '일반' ? '사용자 환경' : group,
            field: title,
            Symbol,
          },
        ]
      })
    : []

  function select(id: (typeof items)[number][1], field?: string) {
    highlightTerm(field ?? hits.get(id)?.[0] ?? trimmedQuery)
    search('')
    menu(false)
    go('settings', id)
  }

  const groupLabel = activeGroup === '일반' ? '사용자 환경' : activeGroup

  return (
    <div className={'preferences settings-layout' + (mobileMenu ? ' menu-visible' : '')}>
      <aside className="settings-nav" aria-label="설정 항목">
        <div className="settings-back-bar">
          <button
            type="button"
            className="plain brand-pill settings-back-btn"
            onClick={exitSettings}
            aria-label="orbit 이전 화면으로 돌아가기"
            title="이전 화면으로 돌아가기"
          >
            <ArrowLeft aria-hidden="true" />
            <OrbitBrand />
          </button>
        </div>

        <div className="settings-search-wrap">
          <label className="query">
            <Search />
            <input
              id="settings-query"
              type="search"
              value={query}
              onChange={(e) => search(e.target.value)}
              aria-label="설정 검색"
              placeholder="설정 검색…"
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return
                if (e.key === 'Enter' && flatResults.length) {
                  e.preventDefault()
                  const first = flatResults[0]
                  select(first.key, first.field)
                } else if (e.key === 'Escape') {
                  e.preventDefault()
                  if (query) search('')
                  else exitSettings()
                }
              }}
            />
            {query && (
              <button
                type="button"
                className="plain query-clear"
                aria-label="검색어 지우기"
                onClick={() => search('')}
              >
                <X />
              </button>
            )}
          </label>
        </div>

        <div ref={watchEdges} className="category-scroll">
          {trimmedQuery ? (
            <div className="settings-search-results" role="listbox" aria-label="검색 결과">
              {flatResults.map((res, idx) => {
                const Symbol = res.Symbol
                return (
                  <button
                    key={res.id}
                    type="button"
                    className={'plain search-hit-item' + (idx === 0 ? ' is-first' : '')}
                    onClick={() => select(res.key, res.field)}
                  >
                    <Symbol />
                    <span className="search-hit-text">
                      <b className="truncate">{res.field}</b>
                      <small className="truncate">
                        {res.group} › {res.title}
                      </small>
                    </span>
                    {idx === 0 && <kbd>↵</kbd>}
                  </button>
                )
              })}
              {!flatResults.length && <p className="settings-no-hits">일치하는 설정이 없습니다.</p>}
            </div>
          ) : (
            filtered.map(([group, key, title, Symbol], i) => (
              <div key={key} className="category-item-wrap">
                {filtered[i - 1]?.[0] !== group && <h3>{group === '일반' ? '사용자 환경' : group}</h3>}
                <button
                  type="button"
                  className="plain category-btn"
                  aria-current={key === activeKey ? 'page' : undefined}
                  onClick={() => select(key)}
                >
                  <Symbol />
                  <span className="truncate">{title}</span>
                </button>
              </div>
            ))
          )}
        </div>

        <div className="settings-nav-footer">
          <button
            type="button"
            className="plain settings-version-btn"
            onClick={() => select('about')}
            title="버전 및 업데이트 상태 확인"
          >
            <img src="/axis.svg" alt="" />
            <span className="truncate">orbit {state.release?.version ?? ''}</span>
            <small>
              {state.mode === 'pi' ? '로컬 Pi' : state.mode === 'preview' ? '미리보기' : '관리 전용'}
            </small>
          </button>
        </div>
      </aside>

      <article className="settings-card-shell">
        <header className="settings-topbar" data-scrolled={scrolled}>
          <button type="button" className="plain back-categories" onClick={() => menu(true)}>
            <ChevronLeft />
            <span>설정</span>
          </button>
          <div className="settings-breadcrumbs" aria-label="현재 위치">
            <span>설정</span>
            <ChevronRight />
            <span>{groupLabel}</span>
            <ChevronRight />
            <b>{tab}</b>
          </div>
          <span ref={drag} className="drag-zone" aria-hidden />
          <Icon label="설정 닫기 (Esc)" onClick={exitSettings}>
            <X />
          </Icon>
        </header>

        <div
          className="settings-body"
          ref={detail}
          onScroll={(e) => {
            const next = e.currentTarget.scrollTop > 4
            if (next !== scrolled) setScrolled(next)
          }}
        >
          <div className="settings-inner">
            <header className="settings-page-head">
              <h1>{tab}</h1>
              {pageDesc && <p className="settings-page-desc">{pageDesc}</p>}
            </header>

            {Content && <Content key={activeKey} />}

            {activeKey === 'rules' && (
              <>
                <Group
                  title="전체 지침"
                  description="모든 봇과 프로젝트의 새 요청에 기본으로 포함합니다. 도구 실행 권한을 따로 부여하지는 않습니다."
                >
                  <div className="settings-card-pad">
                    <textarea
                      rows={6}
                      maxLength={12000}
                      aria-label="전체 지침"
                      placeholder="예: 답변은 결론부터 간결하게 작성하고, 변경한 파일 경로를 함께 적어 주세요."
                      value={value}
                      onChange={(e) => {
                        set(e.target.value)
                        mark(false)
                      }}
                    />
                    <div className="actions">
                      {saved && <small role="status">저장했습니다.</small>}
                      <button
                        className="primary btn-sm"
                        disabled={busy || state.global === value.trim()}
                        onClick={async () => {
                          if (await execute({ type: 'global.save', instructions: value })) mark(true)
                        }}
                      >
                        저장
                      </button>
                    </div>
                  </div>
                </Group>

                <Group
                  title="공유 규칙"
                  description="서로 다른 그룹에 속한 프로젝트에서도 필요한 규칙 묶음을 선택해 함께 적용할 수 있습니다."
                  action={
                    <button className="btn-sm" onClick={() => edit({ kind: 'pack' })}>
                      <Plus />
                      규칙 추가
                    </button>
                  }
                >
                  {state.packs.length ? (
                    state.packs.map((pack) => (
                      <button
                        type="button"
                        className="plain settings-nav-row"
                        data-settings-row=""
                        key={pack.id}
                        onClick={() => edit({ kind: 'pack', pack: pack.id })}
                      >
                        <span className="option-label">
                          <b>{pack.id}</b>
                          {pack.instructions && (
                            <small className="truncate">{pack.instructions.slice(0, 90)}</small>
                          )}
                        </span>
                        <Pencil className="settings-row-chevron" />
                      </button>
                    ))
                  ) : (
                    <div className="settings-card-empty">
                      <p>등록된 공유 규칙이 없습니다.</p>
                      <button className="primary btn-sm" onClick={() => edit({ kind: 'pack' })}>
                        <Plus />첫 공유 규칙 만들기
                      </button>
                    </div>
                  )}
                </Group>
              </>
            )}
          </div>
        </div>
      </article>
    </div>
  )
}
