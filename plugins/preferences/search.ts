// Search without mounting hidden settings screens or contacting the host.
const fields: Record<string, string[]> = {
  appearance: [
    '화면 모드',
    '인터페이스 글꼴',
    '화면 확대·축소',
    '텍스트 대비 높이기',
    '애니메이션 줄이기',
    '사이드바',
    '간격 좁게 표시',
    '프로젝트 표시',
    '프로젝트의 작업 페이지 표시',
  ],
  chat: [
    '메시지',
    '전송 키',
    '새 메시지 따라가기',
    '보낸 후 최신 메시지로 이동',
    '맞춤법 검사 및 자동 수정',
    '작업 진행 내역 표시',
    '다음 메시지 자동 제안',
    '대화 모양',
    '대화 글꼴',
    '본문 크기',
    '코드 크기',
    '줄 높이',
    '최대 너비',
    '빠른 명령',
  ],
  notifications: [
    '알림 받기',
    'Mac 앱 종료 후에도 작업 알림 받기',
    '현재 보고 있는 대화 알림 끄기',
    '숨긴 프로젝트 알림 끄기',
    '알림음',
    '알림에 대화 이름과 요청 표시',
    'Dock에 읽지 않은 항목 수 표시',
    '방해금지 시간',
    '알림을 끌 시간',
    '알림을 받을 때',
    '프로젝트와 대화별 알림',
    '테스트 알림 보내기',
  ],
  keyboard: ['앱 단축키', '터미널 안에서는 터미널 키 우선'],
  terminal: [
    '입력과 스크롤',
    '줄 높이',
    '최소 색상 대비',
    '굵은 글자를 밝은 색으로 표시',
    '입력할 때 맨 아래로 이동',
    '커서 깜박임',
    'Option을 Alt로 사용',
    '선택한 글자 자동 복사',
    '복사할 때 공통 들여쓰기 제거',
    '우클릭으로 붙여넣기',
    '단어 구분 문자',
    '호스트 최대 터미널 연결 수',
    '여러 줄 붙여넣기 전에 확인',
    '스크롤 속도',
    '글꼴',
    '크기',
    '커서',
    '기록 줄 수',
  ],
  sessions: [
    '기본 엔진',
    '앱 제어',
    '새 세션 열기',
    '기존 세션 다시 열기',
    '첫 메시지로 세션 이름 짓기',
    '앱을 시작할 때 최근 대화 열기',
    '작업 중인 창이나 터미널 연결을 닫기 전에 확인',
    '열기 방식',
    '이 기기에 기억한 방식',
  ],
  agent: ['기본 모델', '토큰과 계정 한도', '모델', 'Intelligence UI', '자동 이어가기'],
  execution: [
    '동시 실행 제한',
    '위임 깊이',
    '작업 중 자동 잠자기 방지',
    '유휴 워커 유지 시간',
    '진행 및 대기 중',
  ],
  access: [
    '호스트 도구 허용 범위',
    '앱 제어',
    '코딩 도구',
    '실행 전 승인 요청',
    '브라우저 제어',
    '작업 페이지 도구 사용',
  ],
  automation: ['모든 자동화 실행 전 승인'],
  browser: [
    '시작 페이지',
    '기본 검색 엔진',
    '답변의 웹 링크',
    'Orbit 링크를 백그라운드 탭에서 열기',
    '기본 확대 비율',
    '제어 차단 사이트',
    '이 대화의 브라우저 데이터',
  ],
  general: [
    '업데이트 및 버전 관리',
    '업데이트 후 앱 다시 열기',
    '기본 세션',
    '전체 검색',
    '사용량',
    '실행 환경',
    '시작 안내',
  ],
  diagnostics: [
    '업데이트 및 버전 관리',
    '연결 진단',
    '최근 실패 및 확인이 필요한 작업',
    '배포 전 검증과 복구',
    '업데이트 후 앱 다시 열기',
  ],
  connection: ['이 기기', '연결 중인 기기와 창', '다른 기기에서 접속'],
  storage: [
    '호스트 저장공간',
    '큰 대화 기록',
    '개인정보와 텔레메트리',
    '백업 및 복원',
    '자동 백업',
    '수동 백업',
    '백업 보관 기간',
    '백업 용량 기준',
    '복원할 백업',
    '새 폴더로 복원',
    '대화 내보내기',
    '대화',
    '메시지 및 결과',
  ],
  archived: ['보관한 봇과 대화', '보관한 자동화', '삭제한 작업 페이지'],
  plugins: ['프로젝트 열기', '설치 관리', '양식으로 만들기', 'AI 초안', 'JSON', '봇 권한'],
  skills: ['프로젝트 서버 사용', '기본 도구 노출', 'Pi 스킬과 프롬프트', '프로젝트 MCP'],
  rules: ['전체 지침', '공유 규칙'],
  about: ['업데이트 및 버전 관리', '업데이트 후 앱 다시 열기', '현재 실행 모드', '시작 안내'],
}
const aliases: Record<string, string> = {
  '기본 검색 엔진': '브라우저 구글 Google 네이버 Naver DuckDuckGo 덕덕고 Bing 빙 Brave 주소창 검색엔진',
  '기존 세션 다시 열기': '매번 선택 마지막 사용 방식 채팅 터미널',
  '앱 제어': 'Windows Mac Cua Driver 권한',
  '작업 중 자동 잠자기 방지': '절전 caffeinate',
  '기록 줄 수': '스크롤백 scrollback',
  '큰 대화 기록': '대용량 채팅',
  '빠른 명령': '추천 프롬프트 템플릿',
  '호스트 최대 터미널 연결 수': '최대 개수',
  '방해금지 시간': '방해 금지 quiet',
  '답변의 웹 링크': '라우팅 외부 시스템 내장 브라우저 매번 선택',
  'Mac 앱 종료 후에도 작업 알림 받기': '백그라운드 알림',
  '백업 보관 기간': '백업 정리 삭제',
  '업데이트 및 버전 관리': '자동 업데이트 배포 버전 확인 점검 롤백 복구',
  '업데이트 후 앱 다시 열기': '업데이트 미루기 지연 연기 보류 자동 적용 직접 선택',
  '프로젝트 MCP': '서버 연결 봇 조회',
}
export const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s·/]+/g, '')
export function matchFields(key: string, title: string, query: string, extras: string[] = []) {
  const words = query.trim().split(/\s+/).map(normalize).filter(Boolean)
  if (!words.length) return []
  return [...new Set([...(fields[key] ?? []), ...extras])]
    .filter((field) => {
      const terms = normalize(field + ' ' + (aliases[field] ?? ''))
      return (
        words.some((w) => terms.includes(w)) &&
        words.every((w) => terms.includes(w) || normalize(title).includes(w))
      )
    })
    .sort((a, b) => Number(normalize(b) === normalize(query)) - Number(normalize(a) === normalize(query)))
}
