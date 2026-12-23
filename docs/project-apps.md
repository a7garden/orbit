# 프로젝트 앱과 작업 페이지

[내장 플러그인](architecture.md)은 빌드에 포함된 기능을 등록한다. 프로젝트 앱을 설치해도 내장 플러그인이나 실행 권한이 추가되지 않는다.

Orbit에서 **앱**은 사용할 수 있는 기능을 등록하고, **작업 페이지**는 그 기능을 프로젝트 안에서 여는 개별 작업물이다. 보드 두 개를 같은 앱으로 만들어도 항목은 섞이지 않는다. 사이드바와 `#page/<UUID>`에서 같은 페이지를 연다. 이름을 눌러 바꿀 수 있다. 페이지 삭제는 보드 항목도 삭제하지만, 대화·작업 기록은 삭제하지 않는다.

## Roam과의 차이

참조한 배포본은 `@earendil-works/pi-roam@1.11.0`이다. [Apps](https://github.com/earendil-works/pi/blob/main/apps/roam/docs/apps.md)의 App은 전역 UI이며, 프로젝트 같은 장소에서 어느 앱으로 열지 정한다. 장소에 속한 실제 작업물은 Thing이고 View가 이를 표시한다. [Coding](https://github.com/earendil-works/pi/blob/main/apps/roam/plugins/coding/README.md)은 프로젝트 종류와 세션 작업 화면을 등록한다. [Harness](https://github.com/earendil-works/pi/blob/main/apps/roam/docs/harness.md)는 세션 워커에서 Durable을 열고, [Coding tools](https://github.com/earendil-works/pi/blob/main/apps/roam/plugins/tools/README.md)는 위치별 설정에 따라 도구를 제공한다. `pi.coding` 자체가 모델을 구동하는 CLI는 아니다.

Orbit은 이 역할 분리를 참고해 직접 구현했다. `server/project-apps.ts`가 앱과 작업물의 저장·조회, `web/pages.tsx`가 화면, `server/durable.ts`가 기본 에이전트의 실행과 코딩 도구 등록을 담당한다. Roam 서버·플러그인 바이너리·임의 JS·HTML을 로드하지 않는다. Roam의 전체 앱 전환, 플러그인 저장소, 공동 편집이나 임의 위젯 실행 기능을 제공하는 것은 아니다.

## 앱 등록과 사용

별도 설치 없이 `coding`과 `boards`를 사용할 수 있다. 프로젝트에서 **새 페이지**를 눌러 유형을 선택한다. 프로젝트 이름 `Moonlight`는 예시다. 소스에서는 `orbit` 대신 `npm run --silent cli --`를 쓴다.

```sh
orbit apps Moonlight
orbit app install Moonlight --json '{"version":1,"id":"qa","name":"품질 관리","actions":[{"kind":"board","id":"bugs","name":"결함 목록","columns":["접수","재현","수정"]},{"kind":"prompt","id":"check","name":"회귀 점검","instructions":"변경된 동작과 회귀 위험을 점검해 주세요."}]}'
orbit command --json '{"type":"page.create","project":"Moonlight","app":"qa","action":"bugs","name":"모바일 QA"}'
orbit app view Moonlight coding threads
orbit app run Moonlight qa check THREAD_ID '로그인 흐름'
```

- 프로젝트마다 앱 ID가 독립적이다. 같은 ID는 덮어쓰지 않는다. `orbit app remove Moonlight qa`는 그 앱을 쓰는 페이지가 없을 때만 가능하다. 기본 앱은 제거할 수 없다.
- `shared/model.ts`의 `projectApp`이 버전 1의 정본이다. `board`는 열 2~6개와 항목 최대 500개, `threads`는 프로젝트 대화 목록, `runs`는 최근 작업 목록(`limit` 1~100), `prompt`는 명시적으로 보낼 때만 실행되는 대화 지침이다. 앱의 지침은 신뢰할 수 있는지 확인한다. 요청을 보내면 해당 대화의 도구를 쓸 수 있다. 새로운 종류의 화면·동작에는 Orbit 코드 변경이 필요하다.
- `GET /api/apps?project=Moonlight`는 사용 가능한 앱 목록이다. `&app=coding&action=recent`처럼 두 키를 함께 주면 목록 기능을 조회한다. `GET /api/state`의 `pages`는 페이지 목록이고 `GET /api/pages/<UUID>`는 정의와 항목을 돌려준다. 조회로 에이전트를 실행하지 않는다.
- 기존 `POST /api/commands`에 `app.install`, `app.remove`, `app.run`, `page.create`, `page.rename`, `page.remove`, `page.item`, `page.drop`, `project.tools`를 보낸다. API는 `X-Orbit-Client: 1`, 쓰기는 `Content-Type: application/json`을 요구한다. 수정할 때는 페이지 `id`와 최신 `revision`을 보낸다. `page.item`은 `item` UUID와 `title`, 0부터 시작하는 `column`으로 추가·수정한다. `page.drop`은 `item`으로 삭제한다. 오래된 버전이면 409를 반환하므로 다시 읽고 변경을 확인한다. `app.run`은 동일 프로젝트의 `thread`와 요청별 `request` UUID가 필요하다. 개별 앱 키는 접근 제어 수단이 아니다. 호스트는 기존 단일 사용자 신뢰 경계를 따른다.

## 코딩 에이전트

```sh
orbit agents
orbit code Moonlight
orbit code Moonlight durable THREAD_ID
orbit code Moonlight pi
orbit code Moonlight claude
orbit code Moonlight codex
```

`orbit code PROJECT`는 새 프로젝트 대화를 만들어 기존 채팅 콘솔을 연다. `durable THREAD_ID`는 프로젝트 대화를 이어가며 기존 SDK 이력의 형식을 변경하지 않는다. 새 대화의 엔진은 Pi Durable이다. 프로젝트의 코딩 도구 설정은 해당 프로젝트에 속한 Durable 대화와 봇에 적용한다. `read`, `write`, `edit`, `bash`는 각각 별도의 도구이며 OS 권한이 아니다. 예를 들어 `bash`가 켜져 있으면 다른 도구 없이도 파일을 수정할 수 있다. 단체방과 미리보기에는 코딩 도구를 제공하지 않는다.

`orbit agents`는 로컬 실행 파일을 탐색한다. 외부 에이전트는 호출한 터미널에서 프로젝트 폴더로 이동해 고정된 실행 파일을 직접 시작한다. HTTP에서 실행 파일이나 인수를 전달할 수 없다. 외부 CLI는 자체 로그인·권한·이력을 사용한다. 외부 프로세스에 자동으로 연결하거나 그 대화를 Durable에 가져오지 않는다. 앱의 기존 터미널 패널은 계속 `orbit chat` 전용이다.
