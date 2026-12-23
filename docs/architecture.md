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

## 기능 추가 예: 프로젝트 파일 비교 패널

1. `plugins`에 `{id: 'compare', contributes: [{slot: 'panel', id: 'compare', title: '파일 비교', requires: 'project', toolbar: true, slash: 'compare'}]}`를 추가한다.
2. `web/panels.tsx`의 `panelViews.compare`에 아이콘과 렌더 함수를 연결한다. 프로젝트가 있는 창에서 패널과 상단 버튼을 볼 수 있고, 프로젝트 대화에서는 `/compare`로 연다. 화면 등록만으로 파일 접근 API가 생기지 않는다.
3. `test/plugins.test.ts`의 컨텍스트별 노출 기대값을 갱신한다. `npm run check`, `npm test`, `npm run build` 후 프로젝트가 없는 대화와 프로젝트 대화에서 버튼·명령·전환을 비교한다. 서버 기능을 바꿨다면 해당 API와 실행 워커도 검증한다.

등록은 소스 변경과 재빌드가 필요한 **내장 기능**이다. 반면 `orbit app install`로 설치하는 [프로젝트 앱](project-apps.md)은 기존 `board`, `threads`, `runs`, `prompt` 동작만 조합한다. 프로젝트 데이터에서 JS·HTML·실행 경로를 로드하거나 도구를 등록하지 않는다. 도구 허용 목록 자체는 OS 샌드박스가 아니며 `bash`는 파일을 수정할 수 있다.
