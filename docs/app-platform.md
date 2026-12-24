# 프로젝트 앱과 확장

## 앱 추가

**프로젝트 홈 → 앱 추가**에서 에이전트에게 원하는 동작을 설명하거나, 이미 있는 앱 아이콘을 누른다. 작업 보드·프로젝트 대화·최근 작업·변경 검토는 별도 앱 종류가 아니다. 같은 보관함에 미리 넣어 둔 앱이다. 실행 화면은 HTML이고, 연결된 데이터와 서버에서 허용하는 동작은 앱마다 다를 수 있다.

1. “발표 순서를 드래그로 정하고 저장하는 앱을 만들어 줘”처럼 요청한다. 프로젝트의 대화나 봇을 선택한다. 선택할 대화가 없으면 요청할 때 새 프로젝트 대화를 만든다. 모델 호출은 파일·셸·페이지 도구 없이 별도 폴더와 Durable 세션에서 진행된다. 적용 중인 승인 정책은 유지한다.
2. **검토할 앱**에서 아이콘을 눌러 미리 본다. 아이콘과 이름은 바꿀 수 있다. **저장하고 열기**로 승인하기 전에는 다른 프로젝트에 공개하거나 실제 페이지에 쓰지 않는다. 초안은 프로젝트별로 최대 20개다. 코드에 비밀이나 실제 개인 데이터를 넣지 않는다.
3. **사용 가능한 앱**에서 아이콘을 누르고 **추가하고 열기**를 선택한다. 같은 앱을 다른 프로젝트나 새 페이지에서 열어도 기존 페이지 데이터는 복사하지 않는다. 호스트에 이미 설치된 양식 및 서버 확장은 바로 연다.
4. 페이지의 **앱 관리**에서 에이전트에게 수정을 요청한다. **수정안 검토**에서 적용한다. **복사해서 열기**로 독립된 앱을 만들거나 **코드와 버전**에서 이전 화면을 선택할 수 있다. 버전을 바꿔도 저장된 페이지 내용은 되돌아가지 않는다. **기본 화면**은 해당 페이지의 연결을 해제한다. 다른 앱은 **앱 목록**에서 선택한다.
5. **앱 추가**에서 앱을 선택하고 **프로젝트 기본 화면으로 지정**하면 홈에 표시한다. 기존 앱 아이콘과 대화 목록은 유지된다. 서버가 필요한 [신뢰한 확장](#서버-확장-sdk-1)과 [양식 도구](plugin-sdk.md)는 별도 권한으로 관리한다.

프로젝트 대화에서도 봇에게 초안을 요청할 수 있다. 이 경로는 **설정 → 권한 → 봇의 앱 접근 권한 → 조회 및 편집**이 필요하다. 봇은 `orbit_update({op:"design",name,html,icon})`을 쓰며, `orbit_pages({source:페이지UUID})` 또는 `{source:"home"}`으로 받은 버전을 `parent`로 지정해 수정한다. 앱 추가 모달의 도구 없는 생성과 달리 이 권한은 다른 편집 가능한 페이지 수정까지 허용한다.

## HTML 계약

인라인 CSS와 JavaScript가 포함된 HTML 문서 하나를 사용한다(최대 65,536자, JSON 인코딩 후 192 KiB). 스크립트 실행 전 전역 `orbit`을 제공한다.

| 위치 (`orbit.view`) | 사용할 데이터와 동작 |
| --- | --- |
| `preview` | 가상 프로젝트와 임시 상태. `orbit.preview`가 참이다. |
| `canvas` | `orbit.state`는 페이지별 JSON 객체. `await orbit.save({...orbit.state,count:1})`은 전체 상태를 교체한다(128 KiB). |
| `page` | `orbit.items`는 현재 페이지의 행이다. 보드는 `orbit.columns`, `orbit.apply("add",{title,column})`, `update`(item UUID 포함), `drop`({item})을 지원한다. 대화와 최근 작업은 `orbit.open(대화UUID)`로 해당 목록에 있는 대화만 연다. |
| `home` | `orbit.project`와 `orbit.pages`의 id, name, app, action. 사용자가 항목을 선택하면 `orbit.open(id)`로 해당 프로젝트의 페이지를 연다. |
| `extension` | 서버 확장의 원래 화면에서만 해당 확장의 `orbit.apply`와 `orbit.request`를 사용한다. |

앱은 페이지와 프로젝트 홈에서도 `orbit.state`와 `orbit.save`로 JSON 상태를 저장할 수 있다. 보드 항목과 앱 상태는 별도로 보관한다. 호스트가 새 상태를 전달하면 `window`에 `orbitchange` 이벤트가 발생한다. 한 번에 한 요청만 보낸다. 저장은 최신 revision을 요구하며 충돌 시 거절한다. 변경 이벤트에서 최신 값을 읽고 다시 그린다. 자동 병합은 하지 않는다. 봇은 기존 페이지 도구로 상태를 읽고 편집 권한으로 `save` 작업을 호출한다. 위젯에서 직접 대화를 보내거나 봇을 실행할 권한은 없다.

프레임은 `sandbox="allow-scripts"`와 별도 CSP를 사용한다. 원격 스크립트, fetch, 폼 전송, 중첩 프레임, 같은 출처 권한을 허용하지 않는다. 호스트가 프레임별 MessagePort와 페이지를 연결한다. 보안 경계는 브라우저의 샌드박스다. CPU·메모리 한도나 코드의 안전성을 보장하지 않는다. 신뢰하지 않는 코드에는 민감한 데이터를 연결하지 않는다.

### 호스트 API

기존 [클라이언트 헤더와 명령 규약](project-apps.md#앱-등록과-사용)을 따른다. `GET /api/studio?project=PROJECT`는 전역 버전 목록, 이 프로젝트의 초안과 화면 연결을, `GET /api/studio/UUID`는 승인된 버전의 소스를 반환한다. `POST /api/commands`에 다음 type과 project를 보낸다.

- `studio.generate`: `screen:true`, `thread`, `request`, `prompt`, 선택적인 `parent`로 격리된 초안을 요청한다.
- `studio.publish`: name, html, 선택적 icon, parent 및 draft UUID. 새 버전 ID를 반환한다. `copy:true`는 이전 앱과 독립된 ID를 만든다. `studio.dismiss`: draft 삭제.
- `studio.save`: page(생략 시 홈), release, revision, value를 보낸다. `GET /api/studio?project=PROJECT&page=UUID`의 local이 현재 상태다. 자체 JSON 페이지만 저장하는 앱은 기존 `page.apply`의 save를 사용한다.
- `studio.open`: release, name으로 독립된 캔버스 페이지를 생성한다.
- `studio.bind`: page를 생략하면 프로젝트 홈이다. previous에 기존 버전 ID(없으면 null), release에 새 버전 ID(해제는 null)를 지정한다.

호스트 API는 기존 단일 사용자 권한으로 동작한다. UI의 승인 경로가 인증된 로컬 API·셸 실행을 막는 것은 아니다.

## 서버 확장 SDK 1

**서버 모듈은 샌드박스 밖에서 호스트와 같은 권한으로 실행된다.** 소스와 의존성을 검토하고 신뢰하는 절대 경로만 지정한다. 프로젝트나 봇이 전송한 경로를 자동 등록하지 않는다. [예제](../examples/counter/)를 독립 폴더로 복사해 수정할 수 있다.

```sh
npm run build
npm run preview -- --port 51973 --extension "$PWD/examples/counter"
```

프로젝트 **앱 추가 → 누적 횟수**에서 확인한다. 일반 호스트도 `npm start -- --extension /absolute/path`로 실행한다. 여러 개면 옵션을 반복한다. 재시작할 때 경로를 빼면 확장이 비활성화되고 기존 행은 읽기 전용으로 남는다. 같은 ID의 호환 가능한 버전을 다시 연결한다. 별도 설치 파일 복사나 npm 다운로드, 자동 업그레이드·데이터 마이그레이션은 하지 않는다.

- `plugin.json`: sdk 1, 고유한 소문자 id, name, 양의 정수 version. `index.html`은 131,072자 이내의 프레임 화면이다.
- `server.mjs`의 default 함수는 `{z,register,handle}`을 받는다. `register(key,description,inputSchema,(rows,input,values)=>newRows,agent=false)`로 동기 작업을 등록한다. `orbit.apply(key,input)`이 호출한다. Zod 입력을 검증하고 JSON 객체 배열(128 KiB 이내)을 반환한다. `values.get/set/remove`는 해당 페이지·확장 전용 SQLite 값(키별 128 KiB)이고 행과 같은 트랜잭션에서 바뀐다. 보관함에서 영구 삭제하면 함께 지운다. 외부 부수 효과는 작업 안에서 일으키지 않는다.
- 마지막 인자가 true인 작업만 봇이 `orbit_pages({id,actions:true})`로 발견하고 프로젝트 편집 권한으로 `orbit_update`의 apply를 실행할 수 있다. 확장 내부 값이 필요하면 명시적으로 공개 행에 반영한다.
- `handle(method,inputSchema,async (input,rows)=>json)`으로 조회 API를 등록한다. 확장 화면의 `await orbit.request(method,input)`은 `POST /api/extensions/페이지UUID/메서드`로 JSON을 보내고 응답의 value를 받는다. 요청·결과는 각각 128 KiB 이내다. 서버는 페이지에 등록된 확장만 선택한다. 외부 조회가 필요하면 목적지·입력·시간 제한을 서버에서 고정하고 인증 정보는 반환하지 않는다. 조회 API는 자동으로 봇에게 노출되지 않는다.

검증: `npm run check`, `npm test`, `npm run test:sdk`, `npm run build`. [내장 플러그인](architecture.md)과 [양식 SDK](plugin-sdk.md)는 별도로 유지한다.
