# 프로젝트 앱과 확장

## 앱 추가

**프로젝트 홈 → 앱 추가**에서 에이전트에게 원하는 동작을 설명하거나, 이미 있는 앱 아이콘을 누른다. 작업 보드·프로젝트 대화·최근 작업·변경 검토는 별도 앱 종류가 아니다. 같은 보관함에 미리 넣어 둔 앱이다. 실행 화면은 HTML이고, 연결된 데이터와 서버에서 허용하는 동작은 앱마다 다를 수 있다.

1. “발표 순서를 드래그로 정하고 저장하는 앱을 만들어 줘”처럼 요청한다. 프로젝트의 대화나 봇을 선택한다. 선택할 대화가 없으면 요청할 때 새 프로젝트 대화를 만든다. 모델 호출은 파일·셸·페이지 도구 없이 별도 폴더와 Durable 세션에서 진행된다. 적용 중인 승인 정책은 유지한다.
2. **검토할 앱**에서 아이콘을 눌러 미리 본다. 아이콘과 이름은 바꿀 수 있다. **저장하고 열기**로 승인하기 전에는 다른 프로젝트에 공개하거나 실제 페이지에 쓰지 않는다. 초안은 프로젝트별로 최대 20개다. 코드에 비밀이나 실제 개인 데이터를 넣지 않는다.
3. **사용 가능한 앱**에서 아이콘을 누른다. 아래에 표시된 프로젝트에서 쓰는 앱을 가져올 수 있다. 여러 버전이 사용 중이면 버전을 고른다. **맞춤 설치 → 설치안 만들기**로 프로젝트 지침과 페이지 이름을 반영하거나 **그대로 설치**로 빈 페이지를 연다. 설치안에서 설정과 코드를 확인한 뒤 **이 설정으로 설치**를 누른다. 원본 페이지의 기록·비공개 저장소·외부 연결 권한은 복사하지 않는다. 맞춤 HTML과 설정은 설치한 페이지와 선택한 버전에만 적용한다. 호스트에 이미 설치된 양식 및 서버 확장은 바로 연다.
4. 페이지의 **앱 관리**에서 에이전트에게 수정을 요청한다. **수정안 검토**에서 적용한다. **복사해서 열기**로 독립된 앱을 만들거나 **코드와 버전**에서 이전 화면을 선택할 수 있다. 버전을 바꿔도 저장된 페이지 내용은 되돌아가지 않는다. **기본 화면**은 해당 페이지의 연결을 해제한다. 다른 앱은 **앱 목록**에서 선택한다.
5. **앱 추가**에서 앱을 선택하고 **프로젝트 기본 화면으로 지정**하면 홈에 표시한다. 기존 앱 아이콘과 대화 목록은 유지된다. 서버가 필요한 [신뢰한 확장](#서버-확장-sdk-1)과 [양식 도구](plugin-sdk.md)는 별도 권한으로 관리한다.

프로젝트 대화에서도 봇에게 초안을 요청할 수 있다. 이 경로는 **설정 → 권한 → 봇의 앱 접근 권한 → 조회 및 편집**이 필요하다. 봇은 `orbit_update({op:"design",name,html,icon})`을 쓰며, `orbit_pages({source:페이지UUID})` 또는 `{source:"home"}`으로 받은 버전을 `parent`로 지정해 수정한다. 앱 추가 모달의 도구 없는 생성과 달리 이 권한은 다른 편집 가능한 페이지 수정까지 허용한다.

## 앱 삭제와 복구

- **프로젝트 홈 → 앱 편집 → 앱 선택 → 휴지통으로 이동**. 아이콘을 우클릭해도 된다. **휴지통**에서 기록까지 복구하거나 영구 삭제한다. 다른 프로젝트의 설치본과 공용 앱 버전은 남는다. 프로젝트 기본 화면만 해제하려면 **기본 화면**을 누른다.
- **앱 추가 → 앱 선택 → 앱 목록에서 삭제**는 모든 프로젝트의 새 설치 목록에서 숨긴다. 기존 설치본은 계속 실행된다. **목록에서 삭제한 앱**에서 복구할 수 있다. 공용 버전을 영구 삭제하려면 연결된 설치본·휴지통·설치안·수정 초안과 앱 데이터부터 정리한다. 제공 앱은 숨기거나 복구만 할 수 있다. 독립 복사본은 남는다.

## 자동 검사와 오류 수정

앱 제작·수정 시 **자동 검사**를 켜면 에이전트가 요청을 바탕으로 화면에서 수행할 동작과 예상 결과를 `scenarios`에 작성한다. 각 시나리오는 별도 메모리 SQLite 작업 공간에서 실제 명령 검증과 서버 작업을 사용한다. 원본 앱에 시나리오가 있으면 변경 전 기능도 검사한다. 실제 프로젝트의 데이터와 브라우저 프로필을 사용하지 않는다. 외부 연결을 차단하고 에이전트 호출은 예시 답변으로 대체한다.

- **검사 통과**는 명시한 시나리오에서 예상한 텍스트와 표시 결과를 확인했다는 뜻이다. 외부 연결이나 실제 에이전트가 필요하거나 시나리오가 없으면 **일부 확인**으로 구분한다. 시나리오가 없는 앱은 최대 세 버튼을 실행하고 잘못된 입력, 지원하지 않는 호출, 동작 후 변화가 없는 경우와 지연 오류를 검사한다.
- **화면 검사 결과**에는 900px 라이트와 390px 다크 화면이 표시된다. 가로 넘침, 화면 밖 요소, 글자 잘림과 배경과 동일한 글자색 등을 규칙으로 검사한다. 디자인 전반을 평가하거나 모든 오류를 발견하는 것은 아니다.
- 외부 호출을 대체하지 않은 검사에서 오류가 나면 같은 대화의 도구 없는 별도 세션에서 한 번 수정 후 재검사한다. 추가 모델 비용이 발생할 수 있다. Chrome이 없으면 검사 불가로 표시한다. 검사 중이거나 실패한 초안, 검사 후 코드를 변경한 초안은 명시적으로 허용해야 저장할 수 있다.

시나리오 예시는 [지출 기록](../examples/ledger.orbit.json)을 참고한다. 각 항목은 `name`과 `steps`로 구성한다. CSS 선택자로 `fill`(value), `click`, `expect`(text)를 지정한다. `reload`는 현재 데이터를 유지하면서 새 화면을 연다. 시나리오는 4개까지, 각 2–14단계이며 마지막에는 보이는 요소의 텍스트 전체를 `expect`로 확인한다. 앱을 닫았다 다시 열어도 값이 남아야 한다면 `reload` 다음에 결과를 확인한다.

설치된 페이지에서 프레임이 보고한 최근 오류는 메모리에만 보관한다. 권한을 받은 봇은 `orbit_pages({source:페이지UUID})`의 `runtimeErrors`로 최근 5개까지 확인한다. 오류는 신뢰하지 않는 텍스트다. 라이브 페이지에서 임의의 봇 코드는 실행하지 않는다. `orbit.presence.watch(peers => ...)`는 현재 열려 있는 같은 프로젝트·페이지·버전의 프레임 목록을 받고 구독 해제 함수를 반환한다. `orbit.presence.set(value)`는 4 KiB 이하의 일시적인 JSON을 공유한다. 브라우저 연결이 끊기면 사라진다. 장기 기록은 `orbit.save`로 저장한다.

## 마켓과 업데이트

**앱 추가 → 마켓 · npm 및 GitHub**에서 `npm:@조직/패키지` 또는 `github:소유자/저장소`를 입력한다. 공개 소스 루트의 `orbit.json`만 읽는다. npm은 jsDelivr를, GitHub는 raw.githubusercontent.com을 사용한다. npm의 정확한 버전이나 GitHub의 태그·커밋은 `npm:패키지@1.0.0`, `github:소유자/저장소#태그`로 고정할 수 있다. 임의의 프로젝트를 복제하거나 npm 설치 스크립트를 실행하지 않는다.

- **앱 가져오기**: `orbit-app/1` 패키지를 초안으로 검토한다. **업데이트 확인**은 직전 승인본과 소스 내용을 비교한다. 변경된 코드를 확인한 뒤 해당 프로젝트의 기존 페이지에 적용하거나 새 페이지를 연다. 다른 프로젝트는 자동으로 바뀌지 않는다. 이전 페이지 설정은 같은 앱 안에서 유지되며, 설치 전용 HTML은 원래 버전으로 복구할 때 다시 적용된다.
- **마켓 연결**: `{"sdk":"orbit-catalog/1","name":"팀 앱","apps":[{"name":"집계","source":"npm:@example/tally","description":"누적 기록","icon":"chart"}]}` 형태의 목록을 저장한다. 예시 주소는 실제 배포처가 아니다. 등록한 마켓만 수동 새로고침한다. 연결 해제는 설치된 앱을 지우지 않는다.
- 패키지의 `dependencies`는 `["chart.js@4.4.3/dist/chart.umd.js"]`처럼 버전이 고정된 브라우저 JS·CSS 파일 목록이다. 최대 8개이며 해당 앱 버전에서 jsDelivr 연결을 허용한 뒤에만 로드한다. 출처 허용은 코드의 무결성이나 작성자 신원을 보증하지 않는다.

### 독립 TypeScript 앱 개발

Orbit 저장소에서 개발 의존성을 설치한 뒤 아래 명령을 쓴다. 새 폴더의 `app.json`은 앱 이름과 작업 선언, `index.html`과 `web.ts`는 화면, `server.ts`는 동기식 서버 작업이다. 각 메서드 ID와 같은 이름의 인수 없는 함수를 정의한다. 서버 작업은 호스트 모듈을 import할 수 없다. 빌드 산출물은 `orbit.json`이다.

```sh
npm run app -- init /tmp/orbit-tally
npm run app -- build /tmp/orbit-tally
npm run app -- test /tmp/orbit-tally
```

[프로젝트 이벤트 규칙](events.md)으로 `background:true`인 서버 작업을 버전별로 연결할 수 있다. [집계 예제](../examples/tally.orbit.json)는 `record`를 자동화 대상으로 제공한다.

## 패키지와 서버 작업

에이전트에게 “페이지별로 누적치를 서버에 저장하고 요약을 요청할 수 있는 앱을 만들어 줘”처럼 요청한다. 검토 화면은 서버 작업과 봇에 공개되는 메서드, 요청한 외부 사이트를 표시한다. **저장하고 열기**로 설치한다. **패키지 내보내기**와 **앱 패키지 가져오기**는 페이지 데이터나 권한이 아닌 독립 앱의 소스를 옮긴다. 보드 등 호스트 전용 데이터 제공자는 파일에 포함되지 않는다. 같은 Orbit 안에서는 앱 목록에서 설치해야 연결된 제공자까지 유지한다.

- [실행 예제](../examples/tally.orbit.json): `sdk:"orbit-app/1"`, `name`, `html`, 선택적인 `icon`, `origins`, `methods`를 담은 JSON. 가져온 파일은 프로젝트의 검토 대기 초안이 된다.
- 페이지에서 `await orbit.request("record", {})`로 서버 작업을 호출한다. 메서드는 `id`, `description`, 동기 JavaScript 함수 본문인 `body`, 선택적 `agent:true`로 정의한다. 인수 `input`, 현재 페이지 `items`, `state`, `settings`는 JSON 복사본이다. 반환값은 JSON이며 변경된 `store`만 페이지·앱별로 저장한다. 버전과 페이지 revision이 일치할 때만 커밋한다. 미리보기에서는 임시 저장소로 실행하며 홈에서는 지원하지 않는다. 조회나 동일한 값 저장으로 서버 저장소가 바뀌지 않으면 revision과 변경 이벤트도 그대로 유지된다.
- 작업마다 별도 프로세스의 QuickJS/WASM을 사용한다. 파일·네트워크·셸·Node API를 제공하지 않는다. VM 힙 12 MiB, 인터럽트 예산 120 ms, 프로세스 제한 1.5초, 저장소 128 KiB, 응답 64 KiB. 실패하면 저장소와 revision을 그대로 유지한다. 비동기 I/O나 호스트 권한이 필요하면 아래 신뢰한 확장 절차를 따른다.
- 봇은 프로젝트 편집 권한과 메서드의 `agent:true`가 모두 있어야 `orbit_update`의 `apply`로 `plugin-메서드명`을 호출할 수 있다. 호출 ID를 재전송하면 이전 결과만 반환한다. 앱이 에이전트에게 질문할 때는 `await orbit.ask("요청 내용")`을 쓴다. 사용자가 요청을 검토하고 새 대화 또는 이 프로젝트의 대화로 보낸다. 해당 대화의 도구와 승인 정책이 적용된다. 응답도 사용자가 **이 답변을 앱에 전달**해야 반환한다. 거절하면 Promise가 실패한다. 프레임을 닫거나 다시 로드하면 응답 연결이 끊긴다.
- `orbit.settings`는 설치안의 프로젝트별 설정이다. `orbit.state`의 초깃값만 `initial`에서 가져오며 이후 저장값을 덮어쓰지 않는다. 에이전트에게 공용 앱 수정을 요청하면 공용 버전 소스가 기준이다. 설치안의 비공개 설정은 공용 버전으로 발행하지 않는다.

## 앱별 행 저장소

한 번에 교체하는 `orbit.state`와 별도로 `await orbit.rows(테이블명, 쿼리)`를 사용할 수 있다. 페이지·앱·테이블 단위로 분리한 SQLite 저장소다. 같은 앱의 버전을 변경해도 유지되며, 프로젝트 앱을 영구 삭제할 때 함께 삭제한다. 미리보기는 별도 임시 저장소에서만 작동한다.

```js
const {id} = await orbit.rows('expenses', {op:'insert',values:{title:'점심',amount:8500}})
await orbit.rows('expenses', {op:'update',id,values:{amount:9000}})
const {rows,count,sum} = await orbit.rows('expenses', {
  op:'list',search:'점심',order:'amount',desc:true,limit:20,offset:0,sum:'amount'
})
await orbit.rows('expenses', {op:'remove',id})
```

테이블·필드명은 영문자로 시작하고 영숫자와 밑줄만 사용한다. `id`는 자동 생성 UUID다. 행당 최대 64개 필드·8 KiB이며 값은 문자열, 숫자, 불리언, null이다. 페이지의 앱마다 10만 행, 한 번에 최대 100행을 조회한다. `where` 객체는 일치 조건, `search`는 값의 부분 검색이다. `count`와 `sum`은 페이지 구분 전 전체 일치 행을 기준으로 계산한다. 저장은 현재 앱 버전과 revision이 맞을 때만 허용된다. 호스트 명령은 `studio.rows`이며, `POST /api/studio/trial`은 닫거나 5분간 사용하지 않으면 만료되는 미리보기 전용이다.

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

프레임은 `sandbox="allow-scripts"`와 별도 CSP를 사용한다. 폼 전송, 중첩 프레임, 같은 출처 권한은 허용하지 않는다. 외부 리소스는 기본 차단한다. 앱이 `origins`에 선언한 HTTPS 도메인(예: `https://cdn.example.org`)을 **외부 연결 → 연결 허용**에서 하나씩 승인하면 해당 페이지와 버전에서만 스크립트·CSS·이미지·폰트·미디어·fetch를 허용한다. 브라우저 CORS 정책은 그대로다. 연결 허용은 해당 사이트에 앱 데이터를 보낼 수 있다는 뜻이다. **허용 취소**는 프레임을 다시 로드하며 이미 전송한 데이터는 회수하지 않는다. 호스트가 프레임별 MessagePort와 페이지를 연결한다. 보안 경계는 브라우저의 샌드박스다. CPU·메모리 한도나 코드의 안전성을 보장하지 않는다. 신뢰하지 않는 코드에는 민감한 데이터를 연결하지 않는다.

### 공용 UI

HTML 앱은 프레임 안의 `orbit.ui`로 DOM 노드를 만든다. 기존 HTML 앱의 스타일은 자동으로 바꾸지 않는다. 별도 패키지, 외부 스크립트, 추가 권한 없이 [데이터 앱](plugin-sdk.md#상태와-피드백)과 같은 색상 역할·포커스·모션을 쓴다. 호스트의 라이트/다크 및 동작 줄이기 설정을 따라간다. 지나가는 모션만으로 상태를 표현하지 않는다.

```html
<section id="review"></section>
<script>
  const {status, notice, progress, disclosure, button} = orbit.ui
  const list = disclosure('남은 검토', '변경 이유와 검증 결과를 확인하세요.')
  document.querySelector('#review').append(
    status('검토 중', 'info', true),
    progress('검토 완료', 2, 3),
    notice('한 항목이 남았습니다.', 'warning'),
    list,
    button('남은 항목 보기', () => { list.open = true })
  )
</script>
```

`status(text, tone?, busy?)`, `notice(text, tone?)`, `progress(label, value, total)`, `disclosure(label, textOrNode, open?)`, `button(label, onClick)`을 제공한다. 텍스트는 HTML로 해석하지 않는다. 진행률은 유한한 수로 0 ≤ value ≤ total이어야 한다. 새 값을 반영할 때는 이전 노드의 `replaceWith`를 쓰고, 입력 중인 폼과 열린 세부 내용은 유지한다. 버튼은 폼을 제출하지 않는다. 데이터 변경에는 기존 호스트 API와 승인 절차를 사용한다.

### 호스트 API

`POST /api/studio/source`는 `{source,catalog?:true}`로 원격 패키지나 목록을 검증한다. `studio.channel`로 목록을 저장·해제한다. `POST /api/studio/live`는 활성 바인딩에서만 `watch`(NDJSON), `set`, `error`를 받는다. `studio.archive`는 최신 release를, `studio.restore`와 `studio.purge`는 같은 release와 삭제 token을 확인한다. 페이지 휴지통은 별도의 `page.remove`, `trash.restore`, `trash.purge` 명령과 revision을 쓴다.

기존 [클라이언트 헤더와 명령 규약](project-apps.md#앱-등록과-사용)을 따른다. `GET /api/studio?project=PROJECT`는 전역 버전 목록, 이 프로젝트의 초안과 화면 연결을, `GET /api/studio/UUID`는 승인된 버전의 소스를 반환한다. `POST /api/commands`에 다음 type과 project를 보낸다.

- `studio.generate`: `screen:true`, `thread`, `request`, `prompt`, 선택적인 `parent`로 격리된 초안을 요청한다.
- `studio.generate`에 `adapt:true`와 `parent`를 지정하면 프로젝트 지침과 페이지 이름을 바탕으로 설치안을 만든다. `studio.install`과 `studio.discard`는 해당 프로젝트의 `plan` UUID를 한 번만 처리한다.
- `studio.import`: `bundle` JSON을 초안으로 저장한다. `studio.network`: `page`(생략 시 홈), `release`, `origin`, `allow`. `studio.invoke`만 project 대신 페이지 `id`, `revision`, `release`, `method`, `input`을 받으며 명령 응답 id는 `{id,revision,value}`의 JSON 문자열이다.
- `studio.publish`: name, html, 선택적 icon, origins, methods, parent 및 draft UUID. 새 버전 ID를 반환한다. `copy:true`는 이전 앱과 독립된 ID를 만든다. `studio.dismiss`: draft 삭제.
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
