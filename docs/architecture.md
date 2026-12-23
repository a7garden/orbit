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
- `server/durable.ts`: 새 대화의 실행 및 복구. 기존 SDK 이력은 변환하지 않는다. 외부 코딩 CLI는 별도 프로세스이며 Durable 세션이 아니다. [실행과 복구](host.md)
- `web/main.tsx`, `web/workbench.tsx`: 창 배치, 라우팅, 사이드바 열기, 탭, 패널 크기와 수명 관리. 시작 안내는 일반 작업 화면 밖에서 연다. 화면에 필요한 상태는 `useOrbit()`으로 읽는다.

## 내장 플러그인

[shared/plugins.ts](../shared/plugins.ts)는 서버와 클라이언트가 빌드에 포함하는 공통 등록부다. React 컴포넌트, DB 연결, 도구 구현은 넣지 않는다. 호스트에서 `orbit plugins` 또는 `GET /api/plugins`(`X-Orbit-Client: 1`)로 `{version: 1, plugins: [{id, contributes: [...]}]}`을 조회한다. 이 목록은 빌드에 포함된 기능이다. 실행 중인 프로세스, 현재 계정 권한, 특정 프로젝트에 설치한 앱 목록은 아니다. 웹은 API 응답을 실행하거나 원격 모듈을 불러오지 않는다.

| 등록 위치(`slot`) | 구현을 연결하는 곳 | 동작 |
| --- | --- | --- |
| `page` | `web/screens.tsx`, `web/navigation.tsx` | `#id` 또는 `#id/대상`. `activity`가 있으면 왼쪽 도구 모음과 빠른 이동에 노출한다. |
| `sidebar` | `web/rail.tsx`, `web/pane.tsx` | 등록 순서대로 독립 영역을 그린다. 스레드 검색은 페이지를 바꾸지 않는다. |
| `panel` | `web/panels.tsx` | `requires`로 프로젝트 또는 보관되지 않은 대화가 필요한지 정한다. `toolbar`는 상단 버튼, `retain`은 같은 작업 화면에서 다른 패널로 전환해도 유지할지 정한다. |
| `app` | `server/project-apps.ts` | 호스트가 검증한 기본 프로젝트 앱을 제공한다. |
| `tool` | `server/durable.ts` | 등록한 도구와 요청에 허용된 도구의 교집합만 설치하고 활성화한다. 제한된 실행이나 명시적 빈 목록에는 도구를 제공하지 않는다. |

`compilePlugins`는 중복 플러그인 ID, 같은 위치의 중복 ID, 잘못된 식별자, `/stop` 등 채팅 명령과 충돌하는 슬래시 명령을 거부한다. `history`처럼 위치가 다른 ID는 함께 쓸 수 있다. 키 입력과 채팅 제어는 셸·대화 입력기가 담당한다. SDK가 동적으로 제공하는 명령은 이미 표시한 명령을 덮어쓰지 않는다.

## 프로젝트 앱의 공통 조회 계약

앱이 어떤 형태로 표시되든 **화면에 필요한 공개 데이터를 한 번 정의하고 웹과 에이전트가 함께 읽는다.** 화면 DOM이나 스크린샷을 분석하는 방식이 아니다.

- `shared/model.ts`의 `AppView`는 공개 기능 정의(`definition`), 구조화된 데이터(`items`, 중첩 JSON 허용), 페이지 편집 없이도 내용이 바뀌는지(`live`)를 담는다. 저장된 페이지에는 프로젝트·페이지 ID와 `revision`도 붙는다.
- `server/app-views.ts`의 `views`에 각 기능 종류의 읽기 전용 구현을 등록한다. 등록 누락은 타입 검사에서 잡는다. 앱이 새로 설치돼도 기존 종류를 조합한 경우 별도 코드가 필요 없다. 새 종류를 추가할 때는 매니페스트 스키마와 호스트 조회 구현을 추가한다. 프로젝트 범위를 지키고 사용자와 모델에 공개할 수 있는 데이터만 반환한다. 비밀이나 실행 함수는 정의에도 넣지 않는다.
- `ProjectApps.inspect`는 페이지 없이 앱 기능을 조회하고, `ProjectApps.page`는 페이지 상태를 포함한다. 같은 결과를 API와 `orbit_pages`가 사용하므로 에이전트 코드를 기능별로 추가하지 않는다. `web/pages.tsx`의 `renderers`는 선택 사항이다. 전용 화면이 없으면 JSON을 텍스트로 표시한다. 화면에서만 계산한 값은 에이전트가 볼 수 없으므로 공유할 값은 호스트에서 계산한다.
- 조회가 편집·실행 권한을 만들지 않는다. 변경은 별도로 검증한 명령만 허용한다. `live` 화면의 외부 데이터 변화는 페이지 자체의 `revision`을 바꾸지 않는다.

## Durable에서 작업 페이지에 접근하는 경로

`work-pages`는 [프로젝트별 권한](project-apps.md#봇의-작업-페이지-권한)에 따라 `orbit_pages`와 `orbit_update`를 제공한다. 코딩 도구를 하나도 허용하지 않아도 사용할 수 있다.

1. `Engine`은 새 요청과 복구 요청에서 `Workspace.pageBridge`를 해당 실행·시도·세션에 연결한다. 워커로는 허용된 도구 이름만 보낸다.
2. `server/page-tools.ts`는 도구명·Durable 작업 번호·인자만 IPC로 호스트에 전달한다. 호스트가 실행 중인지, 프로젝트와 세션이 일치하는지, 시작 시점과 현재 권한이 모두 유효한지 확인한다. 모델은 대상 프로젝트를 지정하지 못한다.
3. `server/page-bridge.ts`가 정의한 인자만 허용한다. `ProjectApps`는 앱·페이지 목록과 조회 결과의 항목을 각각 30개씩 반환한다. 보드 앱과 첫 페이지 생성은 하나의 트랜잭션이다. 기존 페이지를 바꾸려면 최신 `revision`이 필요하다. 충돌하면 다시 읽어야 한다.
4. 변경과 `page_tool_receipts`를 같은 SQLite 트랜잭션에 기록하고 커밋 후 클라이언트에 변경을 알린다. 같은 실행·작업 번호와 인자의 재호출은 원래 결과를 반환하고 다른 인자면 거부한다. 모델이 **새 작업 번호**로 비슷한 요청을 다시 생성하는 경우까지 중복을 막지는 않는다.

검증은 `test/project-apps.test.ts`의 프로젝트 격리·권한 회수·복구·충돌 검사와 `npm run test:sdk`의 로컬 모의 모델 → Durable 워커 → 호스트 DB 경로를 함께 실행한다.

## 기능 추가 예: 프로젝트 파일 비교 패널

1. `plugins`에 `{id: 'compare', contributes: [{slot: 'panel', id: 'compare', title: '파일 비교', requires: 'project', toolbar: true, slash: 'compare'}]}`를 추가한다.
2. `web/panels.tsx`의 `panelViews.compare`에 아이콘과 렌더 함수를 연결한다. 프로젝트가 있는 창에서 패널과 상단 버튼을 볼 수 있고, 프로젝트 대화에서는 `/compare`로 연다. 화면 등록만으로 파일 접근 API가 생기지 않는다.
3. `test/plugins.test.ts`의 컨텍스트별 노출 기대값을 갱신한다. `npm run check`, `npm test`, `npm run build` 후 프로젝트가 없는 대화와 프로젝트 대화에서 버튼·명령·전환을 비교한다. 서버 기능을 바꿨다면 해당 API와 실행 워커도 검증한다.

등록은 소스 변경과 재빌드가 필요한 **내장 기능**이다. 반면 `orbit app install`로 설치하는 [프로젝트 앱](project-apps.md)은 기존 `board`, `threads`, `runs`, `prompt` 동작만 조합한다. 프로젝트 데이터에서 JS·HTML·실행 경로를 로드하거나 도구를 등록하지 않는다. 도구 허용 목록 자체는 OS 샌드박스가 아니며 `bash`는 파일을 수정할 수 있다.
