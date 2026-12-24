# 프로젝트 앱과 작업 페이지

[내장 플러그인](architecture.md)은 빌드에 포함된 기능과 객체 종류(Kind)를 등록한다. 작업 페이지는 독립 ID와 revision을 가진 객체(Thing)다. 프로젝트 앱을 설치해도 내장 플러그인이나 실행 권한이 추가되지 않는다.

Orbit에서 **앱**은 사용할 수 있는 기능을 등록하고, **작업 페이지**는 그 기능을 프로젝트 안에서 여는 개별 작업물이다. 보드 두 개를 같은 앱으로 만들어도 항목은 섞이지 않는다. 사이드바와 `#page/<UUID>`에서 같은 페이지를 연다. 이름을 눌러 바꿀 수 있다. 페이지 삭제는 보드 항목을 포함해 **앱 휴지통**으로 옮기며, 대화·작업 기록은 삭제하지 않는다. [프로젝트에서 삭제와 앱 목록에서 삭제의 차이](app-platform.md#앱-삭제와-복구)를 확인한다.

## Roam과의 차이

참조한 배포본은 `@earendil-works/pi-roam@1.11.0`이다. [Apps](https://github.com/earendil-works/pi/blob/main/apps/roam/docs/apps.md)의 App은 전역 UI이며, 프로젝트 같은 장소에서 어느 앱으로 열지 정한다. 장소에 속한 실제 작업물은 Thing이고 View가 이를 표시한다. [Coding](https://github.com/earendil-works/pi/blob/main/apps/roam/plugins/coding/README.md)은 프로젝트 종류와 세션 작업 화면을 등록한다. [Harness](https://github.com/earendil-works/pi/blob/main/apps/roam/docs/harness.md)는 세션 워커에서 Durable을 열고, [Coding tools](https://github.com/earendil-works/pi/blob/main/apps/roam/plugins/tools/README.md)는 위치별 설정에 따라 도구를 제공한다. `pi.coding` 자체가 모델을 구동하는 CLI는 아니다.

Orbit은 이 역할 분리를 참고해 직접 구현했다. `server/project-apps.ts`가 앱과 작업물의 저장·조회, `plugins/work-pages/pages.tsx`가 화면, `server/durable.ts`가 기본 에이전트의 실행과 코딩 도구 등록을 담당한다. Roam 서버나 플러그인 바이너리를 사용하지 않는다. [앱](app-platform.md)은 별도의 샌드박스에서 HTML을 실행한다. 프로젝트 홈과 각 페이지에 서로 다른 화면을 지정할 수 있다. 서버 확장은 호스트 시작 시 별도로 지정한다.

## 앱 등록과 사용

입력 필드와 목록을 직접 정의하려면 [프로젝트 플러그인 SDK](plugin-sdk.md)를 사용한다. 아래 `app install` 방식은 기존 기능을 조합하는 앱용이다. SDK 전용 `records`는 패키지 검토와 버전 검사를 거쳐 설치한다.

별도 설치 없이 `coding`과 `boards`를 사용할 수 있다. 프로젝트 홈의 **앱 추가**에서 아이콘을 선택하거나 에이전트에게 새 앱을 요청한다. [봇이 제안한 앱](plugin-sdk.md#대화에서-앱-제안-받기)은 대화 안에서 미리 볼 수 있다. 프로젝트 이름 `Moonlight`는 예시다. 소스에서는 `orbit` 대신 `npm run --silent cli --`를 쓴다.

```sh
orbit apps Moonlight
orbit app install Moonlight --json '{"version":1,"id":"qa","name":"품질 관리","actions":[{"kind":"board","id":"bugs","name":"결함 목록","columns":["접수","재현","수정"]},{"kind":"prompt","id":"check","name":"회귀 점검","instructions":"변경된 동작과 회귀 위험을 점검해 주세요."}]}'
orbit command --json '{"type":"page.create","project":"Moonlight","app":"qa","action":"bugs","name":"모바일 QA"}'
orbit app view Moonlight coding threads
orbit app run Moonlight qa check THREAD_ID '로그인 흐름'
```

- 프로젝트마다 앱 ID가 독립적이다. 같은 ID는 덮어쓰지 않는다. `orbit app remove Moonlight qa`는 그 앱을 쓰는 페이지가 없을 때만 가능하다. 기본 앱은 제거할 수 없다.
- `shared/model.ts`의 `projectApp`이 버전 1의 정본이다. `board`는 열 2~6개와 항목 최대 500개, `threads`는 프로젝트 대화 목록, `runs`는 최근 작업 목록(`limit` 1~100), `prompt`는 명시적으로 보낼 때만 실행되는 대화 지침이다. 앱의 지침은 신뢰할 수 있는지 확인한다. 요청을 보내면 해당 대화의 도구를 쓸 수 있다. 자유 화면은 `studio.publish`로, 서버 동작은 신뢰한 확장으로 추가한다. `canvas`는 JSON 상태를 담는 페이지이고 `extension`은 일반 앱 설치로 등록할 수 없다.
- `GET /api/apps?project=Moonlight`는 사용 가능한 앱 목록이다. `&app=coding&action=recent`처럼 두 키를 함께 주면 목록 기능을 조회한다. `GET /api/state`의 `pages`는 페이지 목록이고 `GET /api/pages/<UUID>`는 정의와 항목을 돌려준다. 조회로 에이전트를 실행하지 않는다.
- 기존 `POST /api/commands`에 `app.install`, `app.remove`, `app.run`, `page.create`, `page.rename`, `page.remove`, `page.item`, `page.drop`, `project.tools`를 보낸다. API는 `X-Orbit-Client: 1`, 쓰기는 `Content-Type: application/json`을 요구한다. 수정할 때는 페이지 `id`와 최신 `revision`을 보낸다. `page.item`은 `item` UUID와 `title`, 0부터 시작하는 `column`으로 추가·수정한다. `page.drop`은 `item`으로 삭제한다. 오래된 버전이면 409를 반환하므로 다시 읽고 변경을 확인한다. `app.run`은 동일 프로젝트의 `thread`와 요청별 `request` UUID가 필요하다. 개별 앱 키는 접근 제어 수단이 아니다. 호스트는 기존 단일 사용자 신뢰 경계를 따른다.

## 앱 조회

페이지를 만들지 않고도 `orbit app inspect PROJECT APP ACTION` 또는 `GET /api/apps/inspect?project=PROJECT&app=APP&action=ACTION`으로 앱 기능을 확인한다. 개별 페이지는 `GET /api/pages/UUID`로 읽는다. 기존 `app view`는 목록 조회용으로 유지한다. API 요청에는 `X-Orbit-Client: 1`이 필요하다.

웹과 에이전트가 같은 [공개 데이터](architecture.md#프로젝트-앱의-공통-조회-계약)를 읽는다. 허용된 에이전트는 `orbit_pages({})`로 앱·기능·페이지를 찾고, `{app, action}`으로 기능을, `{id}`로 페이지를 조회한다. `next`가 숫자이면 다음 조회에 같은 인자와 `offset: next`를 보낸다. 조회 결과는 지시가 아닌 데이터다.

## 작업물 검색과 조작

```sh
orbit things Moonlight
orbit things Moonlight 'QA' 0
orbit thing create Moonlight boards tasks 'QA'
orbit thing get ID
orbit thing actions ID
orbit thing apply ID REVISION add --json '{"title":"로그인 확인","column":0}'
```

`ID`는 생성 결과의 페이지 ID, `REVISION`은 방금 조회한 revision이다. `GET /api/things?project=Moonlight&q=QA&offset=0`은 앱·기능과 페이지의 이름·식별자를 대소문자 구분 없이 검색한다. 본문은 검색하지 않는다. 앱과 페이지를 각각 30개씩 반환하며 다음 요청에는 `next`를 offset으로 쓴다. 조회는 `GET /api/pages/ID`, 작업 목록은 `GET /api/pages/ID/actions`, 생성·변경은 `POST /api/commands`의 `page.create`와 `page.apply`를 사용한다. CLI·API는 로컬 호스트 권한으로 실행한다.

허용된 봇은 `orbit_pages({search:"QA"})`로 찾고 `orbit_pages({id,actions:true})`로 에이전트용 작업 이름·설명·입력 스키마와 revision을 확인한다. 편집 권한이 있으면 `orbit_update({op:"apply",id,revision,operation:"add",input:{title:"로그인 확인",column:0}})`처럼 실행한다. 작업 목록은 권한을 부여하지 않는다. 보드에는 `add`, `update`가 있고 조회 전용 종류는 빈 목록을 반환한다. 충돌 시 객체를 다시 읽고 변경이 여전히 필요한지 확인한다.

## 프로젝트 지침

`project.move`는 프로젝트 `id`의 소속 `group`만 변경한다. `null`은 그룹에서 꺼내며 홈 프로젝트는 그룹에 넣을 수 없다. 폴더와 공유 규칙은 유지되고 새 그룹의 지침을 상속한다.

프로젝트 **설정 → 일반 → 정보와 지침 편집**에서 개별 지침을 저장한다. `project.add`와 `project.edit`의 선택 필드 `instructions`는 최대 12,000자다. 생략하면 유지하고 빈 문자열로 지운다. 전체 → 상위·하위 그룹 → 공유 규칙 다음에 이 프로젝트의 일반 대화와 봇에 적용한다. 원본 폴더나 AGENTS.md를 수정하지 않는다.

## 봇의 작업 페이지 권한

편집 권한이 있는 봇은 `orbit_update({op:"design",name,html})`으로 [검토용 초안](app-platform.md)을 만들 수 있다. 게시와 화면 전환은 페이지 도구로 할 수 없다.

SDK 앱은 [패키지별 접근 권한](plugin-sdk.md#ai-초안과-권한)으로 프로젝트 권한을 더 좁힐 수 있다.

프로젝트 **설정 → 권한 → 봇의 앱 접근 권한**에서 바꾼다. 기본값은 **허용 안 함**이다. 프로젝트별 설정이며 해당 프로젝트의 직접 요청을 받는 Durable 봇과 프로젝트 대화에만 적용한다. 기존 SDK 대화, 외부 CLI, 단체방, 자동화, 네이티브 앱 요청, 미리보기에는 이 도구를 제공하지 않는다.

| 설정 | 봇이 사용할 수 있는 기능 |
| --- | --- |
| `off` | 페이지 도구 없음 |
| `read` | `orbit_pages`로 설치된 모든 앱의 기능 정의와 화면 데이터, 페이지 상태 조회 |
| `edit` | 조회와 함께 `orbit_update`로 보드 앱과 첫 페이지 생성, 기존 앱의 페이지 생성, 페이지 이름 변경, 항목 추가·수정·이동, Kind가 명시적으로 허용한 편집 작업 |

편집을 허용하면 매번 승인받지 않는다. 예를 들어 “출시 검증 보드를 만들고 로그인 재확인을 확인 전 열에 넣어 줘”라고 요청하면 봇이 만든 페이지를 사이드바에서 열 수 있다. 앱·페이지·항목 삭제, 프롬프트 실행, 도구 설정 변경은 이 도구로 할 수 없다. 조회 권한은 사용자 정의 앱에도 적용한다. 대화·최근 작업은 화면의 목록만 제공하고 원본 대화와 실행 결과 본문은 제공하지 않는다. 프롬프트 페이지에 표시되는 지침 본문은 모델이 읽을 수 있지만 조회만으로 실행되지 않는다.

```sh
orbit command --json '{"type":"project.pageAccess","project":"Moonlight","access":"read"}'
```

API는 같은 JSON을 `POST /api/commands`에 전송한다. `GET /api/state`의 `projects[].pageAccess`에서 설정을 확인한다. 권한 확대는 다음 실행에 반영하고, 축소는 진행 중인 실행도 다음 호출부터 검사한다. 권한을 꺼도 이미 모델에 전송하거나 대화에 저장한 내용과 완료한 편집은 되돌리지 않는다. 코딩 도구와 별개의 설정으로, 셸이나 로컬 API 접근까지 막는 격리 장치는 아니다.

## 코딩 에이전트

```sh
orbit agents
orbit code Moonlight
orbit code Moonlight durable THREAD_ID
orbit code Moonlight pi
orbit code Moonlight claude
orbit code Moonlight codex
```

`orbit code PROJECT`는 새 프로젝트 대화를 만들어 기존 채팅 콘솔을 연다. `durable THREAD_ID`는 프로젝트 대화를 이어가며 기존 SDK 이력의 형식을 변경하지 않는다. 새 대화의 엔진은 [호스트와 봇 설정](host.md#대화-엔진과-mac-앱-제어)을 따른다. 프로젝트 **설정 → 파일과 터미널 권한**은 해당 프로젝트에 속한 Orbit 대화와 봇에 적용한다. 제한하면 외부 CLI 대화는 실행하지 않는다. `read`, `write`, `edit`, `bash`는 각각 별도의 도구이며 OS 권한이 아니다. 예를 들어 `bash`가 켜져 있으면 다른 도구 없이도 파일을 수정할 수 있다. 단체방과 미리보기에는 코딩 도구를 제공하지 않는다.

`orbit agents`는 로컬 실행 파일을 탐색한다. 외부 에이전트는 호출한 터미널에서 프로젝트 폴더로 이동해 고정된 실행 파일을 직접 시작한다. HTTP에서 실행 파일이나 인수를 전달할 수 없다. 외부 CLI는 자체 로그인·권한·이력을 사용한다. 대화형 실행은 시작·종료만 추적하며 그 대화 내용을 Durable에 가져오지 않는다. [외부 작업 어댑터](adapters.md)로 별도 요청을 만들면 결과를 받아 검토하거나 이어서 요청할 수 있다. 앱의 기존 터미널 패널은 계속 `orbit chat` 전용이다.
