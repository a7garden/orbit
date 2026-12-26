# 대화 화면과 용어

Orbit에서는 같은 프로젝트의 대화가 폴더를 공유하지만, 대화 기록과 실행은 분리된다. 대화를 닫거나 화면을 옮기는 것만으로 작업을 중단하거나 권한을 바꾸지 않는다.

## 화면에서 쓰는 이름

| 사용자가 보는 말 | 코드에서 찾을 이름 | 구분 |
| --- | --- | --- |
| 대화 / 열린 대화 | `thread`, `threads`, `session.add`, `/threads` | 대화는 기록의 단위다. 열린 대화는 이 창의 탭을 보여 주며 전체 기록을 대신하지 않는다. |
| 채팅 / 터미널 | `surface` | 대화를 여는 방식이다. 외부 CLI는 Orbit 채팅과 별도 기록을 쓸 수 있다. |
| 세션 | Pi·CLI session, PTY | 런타임 연결·이력·토큰·백업을 설명할 때 쓴다. 대화 ID와 Pi 세션 ID는 다르다. |
| 요청 / 실행 / 답변 | `prompt`, `run`, `result` | 새 요청은 실행을 만든다. 추가 지시는 기존 실행에 붙고 단체방 요청은 여러 봇의 실행으로 나뉜다. |
| 승인 요청 / 승인 대기 / 승인 후 실행 | `run.review`, `approval` | 요청은 행동, 대기는 상태, 실행은 승인 결과다. 질문은 **답변 대기**, 실행 여부를 알 수 없으면 **결과 확인 필요**다. |
| 대기열 / 지금 지시 | `queue.*`, `POST /api/steer` | 대기열은 다음 순서다. 지금 지시는 진행 중인 실행에서 다음으로 입력 가능한 시점에 반영된다. |
| 프로젝트 앱 / 데이터 앱 / HTML 앱 | `ProjectApps`, `records`, Studio | 프로젝트 앱은 상위 개념이다. 데이터 앱은 JSON으로 양식과 목록을 정의하고 HTML 앱은 격리된 화면을 제공한다. |
| [대화형 답변](interactive-replies.md) | `orbit-ui`, `visual`, 이전 이름 Intelligence UI | 시안·이미지·차트·선택지 등 답변 안의 표시와 조작이다. 화면 선택과 초안 추가, 메시지 전송은 별개다. |
| 내장 플러그인 | `plugins/*/plugin.json` | 빌드에 포함한 기능 모듈이다. 기존 `orbit plugin`, `plugin.install`, 패키지와 저장 키는 호환성을 위해 유지한다. |

## 입력창 위 상태 캡슐

[영상 25~45초](https://x.com/maria_rcks/status/2135828572988481971)의 Refurnish처럼 대화별로 한 자리에 상태를 모은다. 여러 배너를 위아래로 쌓지 않는다. 알릴 일이 없으면 캡슐을 숨긴다.

- 실행 중에는 경과 시간과 현재 동작을 보여 준다. 펼치면 요청으로 이동하거나 실행 기록을 열 수 있다. 도구 상세 표시를 끄면 도구 이름과 호출 내역을 숨긴다. 답변 본문과 종료된 작업 기록은 대화에 남는다.
- 승인·질문은 새 요청이 올 때 위로 열린다. 접어도 승인하거나 거절하지 않고, 원래 응답 기한도 바뀌지 않는다. 같은 질문의 입력값과 보류한 대기 메시지는 화면을 전환해도 해당 대화를 열어 둔 동안 유지한다.
- 대기열·작업 목록은 숫자를 눌러 전환한다. 전송 확인, 첨부 준비·오류, 음성 입력, 사용 한도와 재개 예약, 대화 정지·보관도 이 자리에서 확인한다. 호스트 연결이 끊기면 재연결을 먼저 보여 준다. 재연결 자체는 승인이나 메시지 전송을 재시도하지 않는다.
- [표시 순서와 전환](../plugins/threads/capsule-state.ts), [대화 상태와 조작](../plugins/threads/composer-status.tsx), [접기와 애니메이션](../plugins/threads/capsule.tsx)을 분리한다. 실행 가능 여부와 권한은 기존 호스트 규칙을 따른다.

사용법은 [사용자 안내](../README.ko.md), 권한과 복구는 [호스트](host.md#실행-중-추가-지시), 화면 제작은 [데이터 앱 SDK](plugin-sdk.md)와 [HTML 앱 SDK](app-platform.md#공용-ui)를 참고한다.

## 대화 안의 작업 내역

- [도구 호출](../web/tool-progress.tsx)은 답변 아래에 요약한다. 펼치면 호출 순서와 종료·오류·중단을 구분할 수 있다. 같은 도구가 연달아 같은 상태로 끝난 경우만 묶는다. 실행 중인 호출과 테스트 명령은 개별 행으로 남긴다. 명령 인수, 파일 내용, 도구 출력은 전달하지 않는다. 테스트 수치는 보관 중인 호출에서 식별한 **명령** 기준이며 개별 테스트 수가 아니다. 설정에서 **작업 진행 내역 표시**를 끄면 호출 내역과 실시간 작업 목록을 숨긴다.
- 접기·펼치기에는 삼각형 대신 +/−를 사용한다. 기본 `details`와 `summary`는 키보드 조작을 유지한다. 다른 화면으로 이동하는 아이콘과 구별한다.
- [공개 작업 목록](../shared/tasks.ts)은 별도 줄의 `[작업 목록]`이나 `TODO:` 등 명시적 제목과 체크 항목으로 구분한다. 도구 호출 전후의 진행 메시지에서는 최신 목록만 캡슐에 표시하고 본문은 보존한다. 완료와 건너뜀을 처리한 항목으로 센다. 완료 캡슐은 5초 후 사라지며, 최종 답변에 포함된 목록은 원래 자리에 펼칠 수 있게 남긴다. 일반 체크리스트, 코드 예제, 복사·내보내기 원문은 바꾸지 않는다.

## 탐색과 도움말

- 액티비티 바의 **작업 기록**, **자동화**, **사용량**은 작업 영역 안의 페이지다. 설정만 현재 화면 위에서 열린다. 자동화에서 실행 기록을 누르면 자동화로 필터링된 기록으로 이동한다. 브라우저 뒤로 가기는 이전 경로를 복원하고 작업 영역 버튼은 마지막으로 열었던 작업 화면으로 돌아간다.
- [도움말](../web/hint-intent.ts)은 마우스를 같은 대상에 잠시 멈추거나 키보드로 이동했을 때 표시한다. 닫기 버튼처럼 더 안쪽에 있는 대상이 우선한다. 클릭·스크롤·드래그·Esc로 닫고, 터치에는 띄우지 않는다.

## T3 Code와 비교한 결정

[영상](https://x.com/maria_rcks/status/2135828572988481971)은 별도 프런트엔드 **Refurnish**의 사례다. 아래 근거는 영상에 보인 모양과 구분해서 읽은 [T3 Code 웹 소스](https://github.com/pingdotgg/t3code/tree/db03ce0da8c2322018c959be23602562418aecfb/apps/web/src)다. 경로는 별도 표시가 없으면 그 아래 `components/` 기준이다. 행마다 사용자 행동과 Orbit의 제약을 함께 적었다.

| # | T3 Code에서 확인한 지점 | Orbit에서의 동작 |
| --- | --- | --- |
| 1 | `sidebar/SidebarThreadRow.tsx` | 봇과 열린 대화에 같은 상태를 쓴다. 긴 이름과 최근 요청은 한 줄로 줄이고 전체 내용은 행의 설명에서 확인한다. |
| 2 | `ThreadNotificationCoordinator.logic.ts` | 승인이 필요한 일과 질문은 진행 표시보다 먼저 보인다. 읽지 않은 완료는 실행 중과 분리한다. `shared/sidebar.ts`가 탭과 사이드바의 기준이다. |
| 3 | `Sidebar.motion.ts` | 행을 옮길 때 목록 전체를 복제하지 않는다. 선택 행만 가까운 위치로 스크롤하고 상태 변화에 짧은 움직임을 쓴다. |
| 4 | `CommandPalette.tsx`, `chat/composerSlashCommandSearch.ts` | 기존 빠른 이동과 슬래시 명령을 유지한다. `/threads`는 탭을 바꾸지 않고 열린 대화를 검색한다. |
| 5 | `RightPanelTabs.tsx`, `preview/PreviewPanel.tsx` | 상단 도구 메뉴에서 현재 대화에 쓸 수 있는 패널과 도구를 연다. 기존 프로젝트 탭과 분할 배치를 유지한다. |
| 6 | `chat/ChatComposer.tsx`, `chat/ComposerPrimaryActions.tsx` | 입력창에서 일반 전송·승인 요청·대기열 추가와 실행 중단을 구분한다. 파일은 첨부와 경로 참조를 구분한다. |
| 7 | `chat/ComposerBannerStack.tsx` | 여러 배너 대신 입력창 위 캡슐 하나에서 질문·승인과 작업 상태를 전환한다. 입력창 위치는 고정한다. |
| 8 | `chat/ComposerPendingApprovalActions.tsx` | 승인 전에 대상과 실행 범위를 검토한다. 일반 텍스트 요청은 거절한 뒤 빈 초안에서 수정할 수 있다. 기존 승인으로 실행하지 않는다. |
| 9 | `chat/ComposerPendingUserInputPanel.tsx` | 확장 질문과 도구별 확인은 현재 호스트의 질문 ID로만 답한다. 새 채팅 메시지로 대신하지 않는다. |
| 10 | `chat/QueuedRunsControl.tsx`, `chat/queuedMessageEdit.ts` | 기존 대기열의 편집 보류·수정·삭제를 유지한다. 순서와 버전을 다시 확인하고 첫 일반 메시지만 지금 지시로 옮긴다. |
| 11 | `chat/ComposerPrimaryActions.tsx`, `chat/ComposerHeldSendBanner.tsx` | 호스트와 워커가 지원할 때만 지금 지시를 제공한다. 확인 응답이 없어도 같은 초안을 중복 실행하지 않는다. 지시 전에 끝난 답변은 별도로 펼치고 검색한다. 도구를 강제로 취소하지 않는다. |
| 12 | `chat/BackgroundWorkDetails.tsx` | 승인 대기 시간 대신 실행을 시작한 시각부터 경과 시간을 센다. 완료 표시는 잠시 후 접고 실패 기록은 남긴다. |
| 13 | `chat/TimelineWorkGroupRows.logic.ts`, `chat/TimelineWorkGroupRows.tsx` | 도구와 테스트는 보고된 횟수와 결과를 먼저 요약하고 세부 내역을 펼친다. 실행하지 않은 검사는 성공으로 세지 않는다. |
| 14 | `chat/ProviderStatusBanner.tsx`, `ConnectionStatusDot.tsx` | 실패한 일반 요청은 텍스트 초안으로 다시 시작한다. 결과가 불확실하면 실행 기록부터 확인한다. 기존 브라우저 재연결은 끊긴 동안 입력을 재생하지 않는다. |
| 15 | `chat/ComposerFeedback.tsx`, `usage/` | 계정 사용 한도와 재개 시각이 확인된 기존 자동 이어가기만 15분 미루거나 취소한다. 임의의 재시도 일정을 만들지 않는다. |
| 16 | `chat/ModelPickerContent.tsx`, `chat/ModelPickerSidebar.tsx` | 즐겨찾기와 최근 모델은 기기별로 관리한다. 실제 목록에 없는 모델을 새로 만들어 보여 주지 않는다. |
| 17 | `chat/ComposerModelEffort.tsx` | 넓은 화면은 모델 옆에 추론 단계를 표시하고 좁은 화면은 슬라이더를 유지한다. 선택한 모델의 지원 단계만 제공한다. |
| 18 | `usage/`, `ComposerContextPermissions.tsx` | 오른쪽 정보에 호스트·Git 브랜치·변경 파일 수·컨텍스트·계정 한도를 가용한 범위에서 표시한다. 누적 사용량과 현재 남은 용량은 다르다. |
| 19 | `files/fileTreeDragMention.ts` | 프로젝트 경로를 끌거나 `@`로 검색한다. 공백은 따옴표로 감싼다. 후보가 없으면 Enter로 전송하지 않고 Esc로 목록을 닫을 수 있다. 다른 프로젝트의 드롭과 상위 경로를 거부한다. 단체방의 봇 지정은 그대로다. |
| 20 | `chat/TimelineMinimap.tsx` | 긴 기록에서 처음과 끝을 포함해 최대 20개 지점을 표시한다. Tab으로 현재 구간에 들어가 ↑·↓ 또는 Home·End로 지점을 고르고 Enter로 이동한다. 짧은 대화에는 지도를 표시하지 않는다. |
| 21 | `chat/useTimelinePositionRestore.ts`, `chat/useTimelineFollow.ts` | 같은 창에서 읽던 요청과 화면 내 위치를 기억한다. 명시한 검색 결과와 항상 따라가기 설정이 우선한다. |
| 22 | `chat/AssistantSelectionToolbar.tsx`, `chat/ComposerPendingTerminalContexts.tsx` | 선택한 답변을 인용하거나 터미널 내용을 초안에 추가한다. 보내기 전에 검토할 수 있다. |
| 23 | `DiffPanel.tsx`, `diffs/DiffCommentAnnotation.tsx` | 실행별 변경과 현재 프로젝트 변경을 구분한다. 경로와 선택한 줄은 인용문으로만 추가한다. PR에 댓글을 쓰거나 자동으로 파일을 되돌리지 않는다. |
| 24 | `chat/ImageAnnotationOverlay.tsx` | 첨부 이미지에 지점과 영역을 표시하고 한 단계씩 되돌린다. 적용하면 초안의 첨부만 바뀐다. |
| 25 | `preview/PreviewView.tsx`, `preview/PreviewAnnotationSpeech.tsx` | 제어가 허용된 내장 브라우저에서 요소를 직접 고른다. 입력·편집 영역과 iframe은 제외하고 구조 경로만 초안에 넣는다. |
| 26 | `chat/VoiceInputPill.tsx`, `chat/VoiceInputSetup.tsx` | 기기 내 인식이 지원되는 언어만 받아쓴다. 설치나 외부 인식으로 대체하지 않는다. |

## 시스템 알림과 업데이트

T3 Code의 [공통 토스트](https://github.com/pingdotgg/t3code/blob/db03ce0da8c2322018c959be23602562418aecfb/apps/web/src/components/ui/toast.tsx)는 기본 위치가 우측 상단이며, 특정 요소에 붙는 피드백은 별도 관리한다. [업데이트 알림](https://github.com/pingdotgg/t3code/blob/db03ce0da8c2322018c959be23602562418aecfb/apps/web/src/components/desktopUpdate.toast.tsx)과 [설치 동작](https://github.com/pingdotgg/t3code/blob/db03ce0da8c2322018c959be23602562418aecfb/apps/web/src/components/sidebar/SidebarUpdatePill.tsx)도 분리한다. Orbit은 알림과 작업을 분리하되 사용자가 정한 자동·수동 갱신 방식을 유지한다.

- 업데이트 대기·실패, 시스템 경고, OS 알림을 전달할 수 없는 경우는 [공통 토스트](../web/toasts.tsx)를 쓴다. 상단 도구 모음 아래 오른쪽에 최대 3개를 겹치지 않게 표시한다. 같은 ID는 교체하고 본문이나 입력창을 밀지 않는다.
- 기본 4.5초, 동작이 있으면 8초 후 사라진다. 포인터나 키보드 포커스가 머무는 동안 유지한다. 닫기는 알림만 닫으며 승인·실행·초안은 건드리지 않는다. 계속 확인해야 하는 내용은 설정·받은함·실행 기록에서 찾는다.
- 입력 오류와 연결 상태는 해당 작업 가까이에 표시한다. 자동으로 적용 가능한 업데이트는 별도 배너 없이 [저장 확인 후 전환](host.md#자동-배포와-앱-업데이트)한다.
- Mac에서는 타이틀바와 사이드바 상단의 빈 영역을 끌어 창을 이동한다. 탭·버튼·입력칸과 창 제어 버튼은 제외한다.

## 공통 화면과 적용 범위

- `ui/`와 `AnimatedHeight.tsx`에서 상태·피드백과 펼침 동작의 역할을 비교했다. Orbit은 별도 모션 라이브러리 없이 `shared/orbit-ui.css`를 React, 선언형 JSON, 격리된 HTML에 적용한다. 상태·안내·진행률·펼침은 같은 의미와 색을 쓰며, OS 또는 Orbit에서 동작 줄이기를 선택하면 이동과 회전을 생략한다. [예제](../examples/review.orbit.json)
- T3 Code의 계정·클라우드 연결, 게스트 인증, PR·이슈 공급자, 원격 환경과 포트 탐색은 별도 서버와 인증이 필요하다. Orbit은 기존 호스트 권한, 프로젝트 폴더, 브라우저 프로필과 연결 정책을 유지한다. 화면의 버튼만 추가해 지원하는 것처럼 보이지 않게 한다.
- 회귀 확인: `npm run check`, `npm test`, `npm run test:sdk`, `node --test test/browser.integration.ts`, `npm run build`. 브라우저에서 대화 이동·키보드 입력·작은 창·동작 줄이기를 함께 확인한다. 모의 모델은 실제 계정과 마이크의 동작을 보증하지 않는다.
