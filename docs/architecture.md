# Orbit의 기능 등록과 실행 경계

Orbit은 하나의 로컬 호스트에 Mac·웹·CLI가 연결되는 구조다. 워크스페이스 데이터와 실행 권한은 호스트가 관리한다. 클라이언트가 화면을 숨기거나 명령을 표시하는 것은 권한 검사가 아니다.

```text
Mac 웹뷰 / 웹 브라우저                     CLI
        │ HTTP · SSE · WebSocket          │ HTTP
        └──────────────┬──────────────────┘
                 Orbit 호스트
           ┌───────────┴───────────┐
    Workspace · ProjectApps    실행 워커
          SQLite             Durable / 기존 SDK
```

- `workspace.ts`, `server/engine.ts`: 프로젝트·대화·요청 상태와 명령 처리. `server/project-apps.ts`가 프로젝트별 앱과 페이지 데이터를 관리한다.
- `server/git.ts`: 프로젝트 홈의 브랜치·변경 파일·사라진 워크트리 기록은 `git status --porcelain`과 `git worktree list --porcelain`으로 읽고, `project.prune`은 `git worktree prune`만 실행한다. 저장소 설정이 호스트에서 프로그램을 실행하지 못하도록 `core.fsmonitor=false`로 호출하고 5초 안에 끝나지 않으면 실패로 본다. 미리보기 모드에서는 prune을 거부한다.
- 프로젝트 대화의 `[프로젝트 · id]` 컨텍스트 블록에는 폴더 경로와 함께 폴더에서 직접 작업하고 워크트리를 만들지 않는 규칙이 들어간다. 실행 시점에 같은 프로젝트의 다른 대화가 진행 중이면 `[공유 폴더]` 안내를 붙인다. 이 안내는 저장하지 않는다. 대기 중인 실행의 `context`는 승인 때까지 비교 가능해야 한다.
- `project.relocate`은 폴더를 바꾼 뒤 그 프로젝트의 Durable 세션이 남긴 `.submitted` 신원 표식의 경로를 함께 고쳐 기존 대화가 새 폴더에서 이어지게 한다. 진행 중인 실행이 있으면 거부한다.
- `server/durable.ts`: 새 대화의 실행 및 복구. 기존 SDK 이력은 변환하지 않는다. 외부 코딩 CLI는 별도 프로세스이며 Durable 세션이 아니다. [실행과 복구](host.md)
- `shared/layout.ts`, `web/workspace.tsx`: 프로젝트 대화의 브라우저·터미널 탭은 `thread/:id/browser`, `thread/:id/terminal` 키를 쓴다. 저장된 문자열만으로 도구를 열지 않고 현재 프로젝트의 유효한 대화에서 대상을 재구성한다. 표시한 패널만 연결하며 같은 프로젝트에서 숨긴 동안 연결을 유지한다. 드롭은 같은 프로젝트의 열린 두 탭만 사용한다.
- `web/main.tsx`, `web/workbench.tsx`: 창 배치, 라우팅, 사이드바 열기, 탭, 패널 크기와 수명 관리. 시작 안내는 일반 작업 화면 밖에서 연다. 화면에 필요한 상태는 `useOrbit()`으로 읽는다.

## 설정, 검색과 알림

- [정책](../shared/preferences.ts)은 `preferences.host`, `preferences.project`, `preferences.thread` 명령의 부분 변경을 검증한다. Workspace가 SQLite에 저장해 모든 클라이언트에 전파한다. 도구는 허용 집합의 교집합, 사이트 차단은 합집합이며 상위 승인은 해제할 수 없다. 모델은 요청을 만들 때 고정한다. 새 실행·Durable 복구 때 호스트가 권한을 다시 계산하고, 작업 페이지 호출은 실행 ID와 현재 권한도 확인한다.
- 입력창에서 `model.pick`으로 지정한 모델과 추론 강도는 대화별 설정이다. 새 실행에 선택값을 저장하고 단체방에서는 각 봇의 설정을 따른다. SDK가 제공하는 모델별 지원 단계만 표시하고, Pi의 전역 설정에는 기록하지 않는다. 컨텍스트 사용량은 선택 모델과 같은 세션 통계로 표시하며 누적 사용량·계정 한도와 구분한다.
- [대화 이미지](../shared/message-images.ts)는 브라우저에서 긴 변 1,800px 이하의 PNG로 다시 인코딩한다. `POST /api/message-images`는 이미지가 있는 `message.send`만 받는다. 일반 명령의 256KiB 제한은 그대로다. 호스트는 디코딩과 번호·본문 대응을 확인하고 실행과 함께 `message_images`에 저장한다. 단체방은 질문당 한 벌만 저장한다. 상태에는 번호만 넣고 본문 화면이 `GET /api/message-images/:id/:slot`으로 필요한 이미지만 가져온다. 두 경로 모두 기존 접근 정책과 `X-Orbit-Client` 검사를 따른다. Durable은 번호 위치에 이미지 블록을 삽입하고 기존 SDK 세션은 본문에 첨부 순서를 표시해 전달한다. 이미지 미지원 모델과 외부 CLI에는 텍스트만 대신 보내지 않는다. DB 및 Pi 세션 백업에는 이미지가 포함될 수 있다.
- [내장 브라우저](../server/browser.ts)는 연결 중인 대화의 현재 HTTP(S) 페이지에서만 Pi 도구를 제공한다. 별도 임시 승인 없이 명령마다 프로젝트·대화 정책과 차단 출처를 검사한다. 단체방과 연결이 끊긴 프로필은 제외한다. 직접 입력과 Pi 명령을 순서대로 처리하고 탭·페이지·연결이 바뀌면 대기 중이던 Pi 명령을 거부한다.
- [기기 설정](../web/preferences.ts)은 브라우저 저장소에서 구독한다. 세션을 명시적으로 열면 그 선택을 한 번만 사용한다. 이후에는 다시 열기 정책에 따라 선택하거나 대화 → 프로젝트 → 호스트 순으로 결정한다. 검색 결과와 보관 기록은 채팅으로 연다. 터미널은 별도 Pi 세션을 만들지 않으며 호스트는 새 콘솔 연결 수만 제한한다.
- `GET /api/messages`는 본문·결과·제목과 프로젝트, 대화, 상태, 시간 범위를 검색해 40건씩 반환한다. 다음 페이지는 마지막 결과의 `cursor`를 `before`로 보낸다. `/api/state?thread=…&focus=…`는 그 대화에 속한 메시지만 추가한다. 내보내기는 실행 문맥과 인증 설정을 제외한다. 답변 본문 자체에는 사용자 정보가 있을 수 있다.
- 알림은 처음 연결할 때 과거 작업을 재생하지 않는다. 승인 대기·한도 대기와 최근 종료 40건을 비교한다. 창 간 중복은 Web Locks와 기기별 최근 이벤트 ID로 억제한다. 장기간 오프라인 상태의 전달 보장은 없으므로 받은함과 작업 기록을 기준으로 확인한다. `/api/connections`는 현재 SSE 창의 연결 유형·시각만 메모리에서 집계한다.
- [프로젝트 MCP](../server/connections.ts)는 선택한 폴더의 `.pi/mcp.json`만 읽는다. 호스트 로컬 요청에 한해 검토한 파일 버전과 일치할 때 기존 서버의 사용 여부와 노출 규칙만 교체한다. 명령·인수·환경 변수·인증 헤더는 응답하지 않는다. 연결 확인은 별도 동의한 인증 없는 루프백 HTTP 주소의 도구 목록 조회뿐이다. 별도 승인한 `POST /api/connectors/:name/ask`만 프로젝트 Durable 봇 한 턴에 `orbit_mcp`를 제공한다. 해당 턴은 일반 코딩·작업 페이지 도구를 받지 않는다. 호스트는 검토한 설정·도구 정의·읽기 권한을 호출 직전에 재검사하고 승인된 인수만 보낸다. 권한은 메모리에서 15분 뒤 만료된다. DB에는 1회 권한이 필요한 요청이라는 표지만 남겨 재시작 후 일반 작업으로 실행하거나 한도 해제 후 재시도하지 않는다. 전역 등록, 명령 실행과 자동 신뢰는 하지 않는다.
- [백그라운드 알림](../server/background.ts)은 설치된 기본 호스트에서만 사용한다. 로컬 Mac 앱의 SSE가 열려 있으면 클라이언트에 맡긴다. 닫혀 있으면 명시적으로 저장한 알림 조건을 읽고 메시지 본문 없이 [네이티브 요청](../mac/Notices.swift)을 만든다. 과거 기록은 재생하지 않는다.
- [사용량](../shared/usage.ts)은 세션별 최신 누적값을 교체한다. Durable은 Pi 모델별 내역, SDK는 메시지와 요약·압축 등 사용량 항목을 집계한다. 전체 토큰에는 캐시가 포함된다. 모델을 식별할 수 없는 항목은 따로 표시하며 내역 자체가 없는 구버전 통계만 마지막 모델로 묶는다.
- [저장소](../server/storage.ts)는 실행 및 배포와 백업을 조정한다. [호스트 복구](host.md#설정-백업과-복원)와 [정책·데이터 보호 회귀 검사](../test/preferences.test.ts)를 함께 유지한다.

## iOS 클라이언트

[iPhone·iPad 앱](mobile.md)은 데스크톱 화면을 내려받지 않는다. `mobile/ios/App`이 앱에 묶인 `web/mobile`을 표시하고 기존 호스트에 연결한다. 호스트는 [허용된 모바일 명령](../server/mobile.ts)만 같은 Engine과 Workspace로 보낸다. 모바일의 받은함·도구 진행·작업 목록은 기존 실행과 알림의 표현이며 별도 실행 큐가 아니다. 로컬 관리 창에서만 연결을 발급·회수한다. [기기 등록](../server/mobile-devices.ts)과 [APNs 제공자](../server/mobile-push.ts)는 프로젝트 폴더나 웹 저장소가 아닌 호스트에서 관리한다.

## 대화와 프로젝트 앱

[화면별 기준과 용어](chat-ux.md)에서 대화·실행·세션, 프로젝트 앱·데이터 앱·내장 플러그인을 구분한다. 상태 우선순위는 `shared/sidebar.ts`, 실행 단계는 `shared/model.ts`에서 관리한다. 호스트와 [데이터 앱](plugin-sdk.md) 및 [HTML 앱](app-platform.md#공용-ui)은 `shared/orbit-ui.css`와 `shared/ui.ts`를 공유한다. [추가 지시](host.md#실행-중-추가-지시)는 일반 대기열 명령과 달리 실행 중인 호스트와 워커 양쪽이 동의해야 하는 요청이다.

## 내장 플러그인

[plugins/](../plugins/) 아래 한 디렉터리가 하나의 신뢰된 내장 플러그인이다. `plugin.json`의 `id`는 디렉터리 이름, `version: 1`은 매니페스트 형식, `order`는 표시 순서, `requires`는 활성화에 필요한 플러그인 ID, `contributes`는 등록할 기능 목록이다. `orbit plugins`와 `GET /api/plugins`는 이 목록을 반환한다.

[생성기](../scripts/plugins.mjs)는 소스 트리만 읽고 `plugins/generated/`에 카탈로그와 환경별 정적 import 목록을 만든다. 매니페스트나 진입점을 바꾸면 `npm run plugins`를 실행하고 생성물도 커밋한다. `npm run check`와 웹 빌드는 오래된 생성물을 거부한다. 실행 중에는 프로젝트 폴더를 검색하거나 매니페스트가 지정한 코드를 실행하지 않는다.

| 진입점 | 역할 | 호스트 |
| --- | --- | --- |
| `contract.ts` | `kind`별 선언형 입력 스키마. 브라우저와 서버가 함께 사용한다. | `shared/model.ts` |
| `server.ts` | `app` 기본 정의, `kind` 조회·변경, `socket` 연결 처리 | `server/thing-host.ts` |
| `agent.ts` | `tool` 구현. Durable 워커가 허용된 이름만 설치한다. | `server/agent-host.ts` |
| `web.tsx` | `page`, `sidebar`, `panel`, 선택적 `kind` 렌더러 | `web/host.ts` |
| `visual.ts` | [대화형 답변](interactive-replies.md)의 `visual` 데이터 스키마, 예제, 텍스트와 이미지 참조 | `shared/intelligence.ts` |
| `presentation.tsx` | 같은 `visual` ID의 데스크톱·모바일 공용 렌더러 | `web/intelligence.tsx` |

[Plugin Host](../shared/plugin-host.ts)는 등록 소유자와 필수 구현을 검사한 뒤 의존성 순으로 각 환경의 `activate()`를 호출한다. 모듈 최상위는 정적 import 순서로 실행되므로 자원 획득은 훅에서 한다. 훅이 반환한 정리 함수는 시작 실패나 `close()` 때 역순으로 한 번씩 실행된다. 이 순서는 화면 표시 순서와 무관하다. 소켓의 출처·배포 잠금·대화 확인은 `server/panels.ts`에서 먼저 처리한다. 봇 제안과 단체방 상태 등 기존 트랜잭션 서비스는 여전히 Workspace가 직접 조합한다.

`npm run plugins:list`로 호스트 없이 의존 순서와 등록 위치를 확인할 수 있다. 생성기는 매니페스트의 알 수 없는 키와 슬롯, 도구와 권한의 잘못된 조합, 필수 진입점 누락을 검사한 뒤에만 생성물을 갱신한다. 발견 단계에서 플러그인 코드를 실행하지 않는다.

`compilePlugins`는 중복 플러그인 ID, 같은 위치의 중복 ID, 잘못된 식별자, `/stop` 등 채팅 명령과 충돌하는 슬래시 명령을 거부한다. `history`처럼 위치가 다른 ID는 함께 쓸 수 있다. 키 입력과 채팅 제어는 셸·대화 입력기가 담당한다. SDK가 동적으로 제공하는 명령은 이미 표시한 명령을 덮어쓰지 않는다.

## 프로젝트 앱의 공통 조회 계약

앱이 어떤 형태로 표시되든 **화면에 필요한 공개 데이터를 한 번 정의하고 웹과 에이전트가 함께 읽는다.** 화면 DOM이나 스크린샷을 분석하는 방식이 아니다.

- `shared/model.ts`의 `AppView`는 공개 기능 정의(`definition`), 구조화된 데이터(`items`, 중첩 JSON 허용), 페이지 편집 없이도 내용이 바뀌는지(`live`)를 담는다. 저장된 페이지에는 프로젝트·페이지 ID와 `revision`도 붙는다.
- 작업 페이지가 영속 객체(Thing)다. `shared/thing.ts`의 `ThingRef`가 ID, 프로젝트, 앱·기능, 이름, revision을 담는다. 기존 `project_pages.items`에 JSON 객체 배열을 저장하며 앱의 기능 정의에서 Kind를 찾는다. 기존 행과 세션 형식은 바꾸지 않는다.
- 새 Kind는 `plugin.json`에 `{"slot":"kind","id":"sample"}`을 등록하고 `contract.ts`에서 `actionFields`와 일치하는 Zod 리터럴을 포함한 `kinds` 튜플을 내보낸다. `server.ts`의 `kind.sample`에 `live`와 `read`를 구현한다. `initial`은 새 페이지의 초기 상태, `operations`는 허용할 변경이다. `server/operation.ts`의 `operation(schema, apply)`로 입력 검증과 상태 반환을 묶는다. 앱 설치만으로 새 Kind가 생기지는 않는다.
- `page.apply` 명령은 `id`, 최신 `revision`, `operation`, `input`을 받는다. 현재 Kind에 등록된 작업만 실행하고 검증한 결과와 새 revision을 같은 트랜잭션에 저장한다. 기존 보드 명령도 유지한다. 작업의 기본 접근 범위는 `host`다. `operation(schema, apply, {description, access: 'edit'})`로 명시한 작업만 에이전트가 발견할 수 있다. 실행하려면 별도로 해당 프로젝트의 편집 권한이 필요하다. 입력 JSON Schema는 Zod 입력에서 생성하며 실행 시 같은 Zod 스키마로 검증한다. 작업은 외부 부수 효과 없이 새 상태를 반환해야 한다. `test/plugin-host.test.ts`에서 별도 소스 트리에 테스트 Kind를 추가해 저장·재개·공통 조회와 변경 거부를 확인한다.
- `ProjectApps.inspect`는 페이지 없이 앱 기능을 조회하고, `ProjectApps.page`는 페이지 상태를 포함한다. 같은 결과를 API와 `orbit_pages`가 사용하므로 에이전트 코드를 기능별로 추가하지 않는다. 플러그인의 `web.tsx`에 등록하는 `kind` 렌더러는 선택 사항이다. 전용 화면이 없으면 JSON을 텍스트로 표시한다. 화면에서만 계산한 값은 에이전트가 볼 수 없으므로 공유할 값은 호스트에서 계산한다.
- 조회가 편집·실행 권한을 만들지 않는다. 변경은 별도로 검증한 명령만 허용한다. `live` 화면의 외부 데이터 변화는 페이지 자체의 `revision`을 바꾸지 않는다.

## Durable에서 작업 페이지에 접근하는 경로

`work-pages`는 [프로젝트별 권한](project-apps.md#봇의-작업-페이지-권한)에 따라 `orbit_pages`와 `orbit_update`를 제공한다. 코딩 도구를 하나도 허용하지 않아도 사용할 수 있다.

1. `Engine`은 새 요청과 복구 요청에서 `Workspace.pageBridge`를 해당 실행·시도·세션에 연결한다. 페이지 접근 권한은 허용된 도구 이름으로만 보낸다. [세션 워커](host.md)를 재사용해도 실행마다 새 브리지와 IPC 식별자를 사용한다.
2. `plugins/work-pages/tools.ts`는 도구명·Durable 작업 번호·인자만 IPC로 호스트에 전달한다. 호스트가 실행 중인지, 프로젝트와 세션이 일치하는지, 시작 시점과 현재 권한이 모두 유효한지 확인한다. 모델은 대상 프로젝트를 지정하지 못한다.
3. `server/page-bridge.ts`가 정의한 인자만 허용한다. `ProjectApps`는 앱·페이지 목록과 조회 결과의 항목을 각각 30개씩 반환한다. 보드 앱과 첫 페이지 생성은 하나의 트랜잭션이다. 기존 페이지를 바꾸려면 최신 `revision`이 필요하다. 충돌하면 다시 읽어야 한다.
4. 변경과 `page_tool_receipts`를 같은 SQLite 트랜잭션에 기록하고 커밋 후 클라이언트에 변경을 알린다. 같은 실행·작업 번호와 인자의 재호출은 원래 결과를 반환하고 다른 인자면 거부한다. 모델이 **새 작업 번호**로 비슷한 요청을 다시 생성하는 경우까지 중복을 막지는 않는다.

검증은 `test/project-apps.test.ts`의 프로젝트 격리·권한 회수·복구·충돌 검사와 `npm run test:sdk`의 로컬 모의 모델 → Durable 워커 → 호스트 DB 경로를 함께 실행한다.

## 기능 추가 예: 프로젝트 파일 비교 패널

1. `plugins/compare/plugin.json`에 ID·형식 버전·표시 순서·의존성과 `{"slot":"panel","id":"compare","title":"파일 비교","requires":"project","toolbar":true,"slash":"compare"}`를 선언한다.
2. 같은 폴더의 `web.tsx`에서 `{panel:{compare:{icon,render}}}`를 기본으로 내보낸다. 패널 노출 조건은 파일 읽기 권한을 부여하지 않는다.
3. `npm run plugins` 뒤 등록과 노출 테스트를 갱신하고 `npm run check`, `npm test`, `npm run build`를 실행한다. 프로젝트 연결 여부에 따라 버튼과 명령이 다르게 표시되는지 확인한다.

등록은 소스 변경과 재빌드가 필요한 **내장 기능**이다. 반면 `orbit app install`로 설치하는 [프로젝트 앱](project-apps.md)은 기존 `board`, `threads`, `runs`, `prompt` 동작만 조합한다. [SDK 1](plugin-sdk.md)은 내장 `records`의 필드·권한·화면·빠른 작업을 선언하는 [프로젝트 패키지](plugin-sdk.md#목록카드와-빠른-작업)다. 검색과 정렬은 화면에서 계산하며, 변경 작업은 설치된 필드 정의에 따라 서버가 허용한 값만 적용한다. `server/plugin-sdk.ts`가 `project_apps`의 현재 정의와 `plugin_releases`의 버전 이력을 한 트랜잭션에서 갱신한다. `operationsFor`는 필드별 입력 스키마를 만들고 작업 페이지 브리지는 실행 시작 시 허용한 정의와 대조한다. SDK 1 패키지에서 JS·HTML·실행 경로를 로드하거나 도구를 등록하지 않는다. [프로젝트 앱과 확장](app-platform.md)은 별도 경계를 쓴다. `server/canvas-library.ts`는 전역 버전과 프로젝트별 연결을 관리한다. `server/widget-frame.ts`와 `plugins/studio/frame.tsx`는 불투명 출처의 프레임에 전용 채널로만 데이터를 전송한다. 설치안과 승인된 페이지별 설정, 외부 출처 허용, 서버 작업 저장소는 `server/app-services.ts`가 관리한다. 에이전트가 제안한 서버 작업은 `server/plugin-vm.ts`의 일회용 QuickJS/WASM에서 실행하며 호스트 함수를 노출하지 않는다. `orbit.ask`는 호스트 UI가 발신과 답변 전달을 각각 확인한다. 입력과 예상 결과가 있는 [앱 검사](app-platform.md#자동-검사와-오류-수정)는 `server/app-check.ts`에서 격리된 Chrome을 사용한다. `server/app-trial.ts`가 미리보기와 검사에 메모리 작업 공간을 제공한다. `server/app-rows.ts`는 앱·페이지별 행 저장과 검색·집계를 담당한다. `server/app-live.ts`는 화면별 임시 상태와 오류를 관리하고 `server/app-sources.ts`는 지원하는 공개 저장소의 JSON만 읽는다. [앱 삭제, 마켓 소스 및 독립 SDK](app-platform.md#앱-삭제와-복구)를 참조한다. `server/extensions.ts`는 시작 인수로 지정한 신뢰된 Node 모듈만 활성화한다. 도구 허용 목록 자체는 OS 샌드박스가 아니며 `bash`는 파일을 수정할 수 있다.
