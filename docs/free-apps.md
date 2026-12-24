# 자유 앱과 신뢰한 확장

## 대화에서 만들기

1. 프로젝트 **설정 → 봇의 앱 접근 권한 → 조회 및 편집**을 선택한다. 이 권한으로 봇은 다른 편집 가능한 페이지도 수정할 수 있다. 파일·셸 권한은 필요 없다.
2. 해당 프로젝트의 Durable 대화에서 “발표 순서를 드래그로 정하는 자유 앱 초안을 만들어 줘. 순서는 페이지에 저장해 줘”처럼 요청한다. 봇은 `orbit_update({op:"design",name,html})`을 호출한다. 서버가 프로젝트에 초안을 최대 20개 보관한다. 초안은 자동 실행되지 않는다.
3. 프로젝트 홈의 **자유 앱 → 초안 검토**에서 코드를 읽고 **미리보기**로 시험한다. 직접 만들려면 예시 HTML을 수정한다. 미리보기 변경은 저장하지 않는다.
4. **저장하고 새 페이지 열기**로 승인한다. **코드가 전역 보관함에 남는다.** 실제 데이터나 비밀을 HTML에 넣지 않는다. 별도 프로젝트에서 같은 버전을 선택해 새 페이지로 열면 상태는 빈 객체로 시작한다.
5. 수정 요청을 받은 봇은 `orbit_pages({source:페이지UUID})` 또는 `{source:"home"}`으로 현재 코드를 읽고 기존 버전의 ID를 `parent`로 지정해 초안을 만든다. 해당 페이지의 **다른 앱으로 열기**에서도 같은 버전에 대한 초안을 검토할 수 있다. 버전 선택 → 미리보기 → **이 버전으로 열기**로 이전 화면을 복구한다. 화면을 바꿔도 데이터는 되돌아가지 않는다. 데이터 구조가 달라졌는지 확인한다.
6. 프로젝트 홈의 **자유 앱**에서 보관함 버전을 선택하고 미리 본 뒤 **프로젝트 기본 화면으로 지정**한다. 홈의 기본 위치에 앱 화면을 표시하며 기존 프로젝트 목록과 설정은 유지한다. **기본 화면**으로 연결을 해제한다.

기존 보드·양식·확장 페이지에도 조회용 화면을 적용할 수 있다. 데이터를 편집하려면 기본 화면으로 돌아간다. 사용자 화면이 실행되지 않아도 호스트의 전환 버튼은 프레임 밖에 있다.

## HTML 계약

인라인 CSS와 JavaScript가 포함된 HTML 문서 하나를 사용한다(최대 65,536자, JSON 인코딩 후 192 KiB). 스크립트 실행 전 전역 `orbit`을 제공한다.

| 위치 (`orbit.view`) | 사용할 데이터와 동작 |
| --- | --- |
| `preview` | 가상 프로젝트와 임시 상태. `orbit.preview`가 참이다. |
| `canvas` | `orbit.state`는 페이지별 JSON 객체. `await orbit.save({...orbit.state,count:1})`은 전체 상태를 교체한다(128 KiB). |
| `page` | `orbit.items`는 현재 페이지에 표시되는 행의 사본. 임의 명령이나 쓰기는 허용하지 않는다. |
| `home` | `orbit.project`와 `orbit.pages`의 id, name, app, action. 사용자가 항목을 선택하면 `orbit.open(id)`로 해당 프로젝트의 페이지를 연다. |
| `extension` | 신뢰한 확장 자체의 화면에만 `orbit.apply`, `orbit.request`를 연결한다. |

호스트가 새 상태를 전달하면 `window`에 `orbitchange` 이벤트가 발생한다. 한 번에 한 요청만 보낸다. 저장은 최신 revision을 요구하며 충돌 시 거절한다. 변경 이벤트에서 최신 값을 읽고 다시 그린다. 자동 병합은 하지 않는다. 봇은 기존 페이지 도구로 상태를 읽고 편집 권한으로 `save` 작업을 호출한다. 위젯에서 직접 대화를 보내거나 봇을 실행할 권한은 없다.

프레임은 `sandbox="allow-scripts"`와 별도 CSP를 사용한다. 원격 스크립트, fetch, 폼 전송, 중첩 프레임, 같은 출처 권한을 허용하지 않는다. 호스트가 프레임별 MessagePort와 페이지를 연결한다. 보안 경계는 브라우저의 샌드박스다. CPU·메모리 한도나 코드의 안전성을 보장하지 않는다. 신뢰하지 않는 코드에는 민감한 데이터를 연결하지 않는다.

### 호스트 API

기존 [클라이언트 헤더와 명령 규약](project-apps.md#앱-등록과-사용)을 따른다. `GET /api/studio?project=PROJECT`는 전역 버전 목록, 이 프로젝트의 초안과 화면 연결을, `GET /api/studio/UUID`는 승인된 버전의 소스를 반환한다. `POST /api/commands`에 다음 type과 project를 보낸다.

- `studio.publish`: name, html, 선택적 parent 및 draft UUID. 새 버전 ID를 반환한다. `studio.dismiss`: draft 삭제.
- `studio.open`: release, name으로 독립된 캔버스 페이지를 생성한다.
- `studio.bind`: page를 생략하면 프로젝트 홈이다. previous에 기존 버전 ID(없으면 null), release에 새 버전 ID(해제는 null)를 지정한다.

호스트 API는 기존 단일 사용자 권한으로 동작한다. UI의 승인 경로가 인증된 로컬 API·셸 실행을 막는 것은 아니다.

## 서버 확장 SDK 1

**서버 모듈은 샌드박스 밖에서 호스트와 같은 권한으로 실행된다.** 소스와 의존성을 검토하고 신뢰하는 절대 경로만 지정한다. 프로젝트나 봇이 전송한 경로를 자동 등록하지 않는다. [예제](../examples/counter/)를 독립 폴더로 복사해 수정할 수 있다.

```sh
npm run build
npm run preview -- --port 51973 --extension "$PWD/examples/counter"
```

프로젝트 **앱 추가 → 앱 선택 → 누적 횟수 → 추가하고 열기**에서 확인한다. 일반 호스트도 `npm start -- --extension /absolute/path`로 실행한다. 여러 개면 옵션을 반복한다. 재시작할 때 경로를 빼면 확장이 비활성화되고 기존 행은 읽기 전용으로 남는다. 같은 ID의 호환 가능한 버전을 다시 연결한다. 별도 설치 파일 복사나 npm 다운로드, 자동 업그레이드·데이터 마이그레이션은 하지 않는다.

- `plugin.json`: sdk 1, 고유한 소문자 id, name, 양의 정수 version. `index.html`은 131,072자 이내의 프레임 화면이다.
- `server.mjs`의 default 함수는 `{z,register,handle}`을 받는다. `register(key,description,inputSchema,(rows,input,values)=>newRows,agent=false)`로 동기 작업을 등록한다. `orbit.apply(key,input)`이 호출한다. Zod 입력을 검증하고 JSON 객체 배열(128 KiB 이내)을 반환한다. `values.get/set/remove`는 해당 페이지·확장 전용 SQLite 값(키별 128 KiB)이고 행과 같은 트랜잭션에서 바뀐다. 보관함에서 영구 삭제하면 함께 지운다. 외부 부수 효과는 작업 안에서 일으키지 않는다.
- 마지막 인자가 true인 작업만 봇이 `orbit_pages({id,actions:true})`로 발견하고 프로젝트 편집 권한으로 `orbit_update`의 apply를 실행할 수 있다. 확장 내부 값이 필요하면 명시적으로 공개 행에 반영한다.
- `handle(method,inputSchema,async (input,rows)=>json)`으로 조회 API를 등록한다. 확장 화면의 `await orbit.request(method,input)`은 `POST /api/extensions/페이지UUID/메서드`로 JSON을 보내고 응답의 value를 받는다. 요청·결과는 각각 128 KiB 이내다. 서버는 페이지에 등록된 확장만 선택한다. 외부 조회가 필요하면 목적지·입력·시간 제한을 서버에서 고정하고 인증 정보는 반환하지 않는다. 조회 API는 자동으로 봇에게 노출되지 않는다.

검증: `npm run check`, `npm test`, `npm run test:sdk`, `npm run build`. [내장 플러그인](architecture.md)과 [양식 SDK](plugin-sdk.md)는 별도로 유지한다.
