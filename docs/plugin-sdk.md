# 프로젝트 플러그인 SDK 1

Orbit을 다시 빌드하지 않고 프로젝트에 입력 폼과 목록을 추가한다. 사용자나 AI가 JSON으로 필드를 정의하면 내장 `records` 플러그인이 화면, 검증, 저장, 봇의 조회·편집 계약을 제공한다. 별도 JS, HTML, 셸 명령, 네트워크 요청, 외부 모듈을 담을 수 없다. 직접 HTML을 작성하거나 서버 로직을 추가하려면 [프로젝트 앱과 확장](app-platform.md)을 사용한다. Orbit 자체의 화면이나 도구 슬롯을 추가할 때는 [내장 플러그인](architecture.md)으로 개발한다.

## 양식으로 시작하기

프로젝트의 **설정 → 앱 관리 → 양식으로 만들기**에서 작업 관리, 지출 내역, 체크리스트 중 하나를 고른다. 각 양식의 입력은 이 화면을 닫기 전까지 따로 유지된다. 앱 ID는 프로젝트 안에서 새 이름으로 정한다. 첫 필드가 항목 제목이므로 위로 이동 버튼으로 순서를 정한다. 선택지는 쉼표로 구분한다. 선택·체크 필드는 그룹 기준으로, 숫자는 합계로 지정할 수 있다. 그룹 기준이나 첫 선택·체크 필드가 필터가 된다.

**예시 데이터로 미리보기**에서 임시 항목 세 개로 검색, 편집, 합계를 시험한다. **검증된 JSON 보기**로 정의를 복사할 수 있다. 양식은 버전 1, 봇 항목 편집 금지로 시작한다. 기존 앱 업데이트나 참조·계산·빠른 작업 등 세부 설정에는 **JSON**를 사용한다. 양식과 직접 입력한 JSON은 서로 덮어쓰지 않는다. 앱은 미리보기 아래에서 추가를 승인해야 설치된다.

## 만들고 미리 보기

```sh
orbit plugin init checks checks.json
orbit plugin schema
orbit plugin check checks.json
orbit plugin preview checks.json --json '{"title":"예시"}'
```

이 네 명령은 호스트, 프로젝트 DB, AI 계정 없이 작동한다. `init`은 기존 파일을 덮어쓰지 않는다. `schema`는 JSON Schema를 출력한다. 키 중복·예약어 등 추가 검증은 `check`로 확인한다. `preview`는 정규화한 정의, digest, 동작별 입력 스키마와 접근 범위를 출력한다. 선택적인 `--json`은 실제 `add` 검증을 메모리에서 한 번 실행한다. 파일은 UTF-8 JSON, 최대 64 KiB다.

```json
{
  "sdk": 1,
  "id": "checks",
  "version": 1,
  "name": "확인 항목",
  "agentEdit": false,
  "fields": [
    { "key": "title", "label": "이름", "type": "text" },
    { "key": "result", "label": "결과", "type": "choice", "options": ["확인 전", "완료"] }
  ]
}
```

`id`와 필드 `key`는 영문 소문자로 시작하며 소문자·숫자·하이픈을 포함해 최대 48자다. `id`는 항목 식별자로 예약되어 필드 키로 쓸 수 없다. 필드는 1~8개, 모두 필수다. `text`는 공백 제거 후 1~240자, `number`는 ±10¹² 범위, `flag`는 불리언, `choice`는 중복 없는 2~12개 선택지 중 하나다. 페이지당 최대 500개 항목을 저장한다. 위 예시의 샘플 입력은 `{"title":"로그인","result":"확인 전"}`이다.

## 대화에서 앱 제안 받기

메인 봇에게 대상 프로젝트 이름과 만들 앱을 요청하거나 프로젝트 대화에서 요청한다. “모양만 보여 줘”도 외부 브라우저가 아닌 Orbit에서 확인한다. 새 SDK 앱은 답변 마지막의 `orbit-app` 코드 블록 한 개로 제안한다. 내용은 `{"project":"등록된 이름","manifest":<SDK 1 패키지>}` 형태다. 새 앱(version 1, agentEdit false, 마이그레이션 없음)만 허용하며 프로젝트 대화는 같은 프로젝트만 대상으로 삼는다. 유효하지 않거나 범위 밖인 제안은 일반 텍스트로 남는다.

**앱 미리보기**는 임시 데이터로만 동작한다. **추가하고 열기** 또는 채팅 제안의 **추가**를 사용자가 선택하면 기존 검증값과 현재 버전을 확인하는 `plugin.install`에 `createPage:true`를 보내 설치와 기본 페이지 생성, 두 이벤트 기록을 한 트랜잭션에서 처리하고 페이지 ID를 반환한다. 이 옵션은 최초 설치에만 사용할 수 있다. 옵션이 없는 CLI 설치와 기존 앱 업데이트는 추가 페이지를 만들지 않는다. 이 과정은 봇의 앱 접근 권한을 늘리지 않는다. SDK의 필드 변경은 Orbit 내부 데이터만 바꾼다. 예를 들어 Live 토글은 외부 공개를 실제로 바꾸지 않는다. 실제 서비스 연결은 서비스 API와 권한을 검토한 별도 구현이 필요하다. 채팅에서 추가한 앱은 대화를 벗어나지 않는다. **여기서 사용**을 누르면 실제 프로젝트 항목을 불러오며 수정 내용도 프로젝트에 저장된다. 별도 페이지가 필요할 때만 **작업 탭에서 열기**를 선택한다.

AI에게는 “`orbit plugin schema`에 맞춰 JSON을 만들고 `check`와 `preview` 결과를 보여 줘. 설치는 하지 마.”처럼 요청할 수 있다. 내장 페이지 도구에는 플러그인 관리 권한이 없다.

## 목록·카드와 빠른 작업

기존 패키지에서 `view`를 생략하면 원래 목록이 그대로 열린다. 위 예시를 다음처럼 업데이트하면 결과별로 카드를 묶고 ‘완료 처리’ 버튼을 추가할 수 있다. 필드는 같으므로 기존 페이지를 지울 필요가 없다.

```json
{
  "sdk": 1,
  "id": "checks",
  "version": 2,
  "name": "확인 항목",
  "agentEdit": false,
  "fields": [
    { "key": "title", "label": "이름", "type": "text" },
    { "key": "result", "label": "결과", "type": "choice", "options": ["확인 전", "완료"] }
  ],
  "view": {
    "layout": "cards",
    "title": "title",
    "details": [],
    "search": true,
    "filterBy": "result",
    "groupBy": "result",
    "sort": { "field": "title", "direction": "asc" },
    "actions": [
      { "id": "complete", "label": "완료 처리", "field": "result", "value": "완료" }
    ]
  }
}
```

- `layout`은 `list`, `cards` 또는 `table`, `title`은 제목으로 쓸 필드 키다. 나머지는 선택 사항이다. `details`는 표시할 필드 키를 순서대로 지정한다. 생략하면 제목 이외의 모든 필드를 보여 준다. 빈 배열이면 제목만 표시한다.
- `view`가 있으면 목록·카드·표를 화면에서 전환할 수 있다. 표에서는 첫 열의 제목으로 항목을 수정한다. 열 이름을 누르면 오름차순·내림차순으로 바뀌며, 계산 결과가 null인 항목은 두 방향 모두 마지막이다. 정렬과 검색은 보기를 전환해도 유지된다. **조건 초기화**는 검색과 필터를 지우고 정의의 기본 정렬을 복구한다. 화면에서 바꾼 보기와 정렬은 저장하지 않는다.
- `search`는 이 페이지에 있는 모든 필드 값의 부분 문자열을 검색한다. `filterBy`와 `groupBy`에는 `choice` 또는 `flag` 키를 지정한다. 선택지는 선언한 순서, 체크박스는 아니요·예 순서다. `sort.direction`은 `asc` 또는 `desc`다. 숫자는 값으로, 선택지는 선언 순서로 정렬한다. 화면 검색·필터·정렬은 저장 순서와 에이전트 조회에 영향을 주지 않는다. 표시하지 않은 데이터도 권한이 있으면 읽을 수 있다.
- `actions`는 최대 4개다. 버튼 하나가 지정된 선택지 하나 또는 불리언 하나를 설정한다. 이미 같은 값이면 버튼이 비활성화된다. 작업 ID와 이름은 중복할 수 없다. `add`, `update`, `remove`, `delete`, `drop`, `run`은 예약어다. 식, 스크립트, 임의의 필드 대입은 지원하지 않는다.
- `orbit thing actions PAGE_ID`에서 동작을 확인하고 `orbit thing apply PAGE_ID REVISION complete --json '{"id":"항목 UUID"}'`로 실행한다. 변경할 값은 요청자가 아니라 설치한 패키지가 정한다. 봇에게도 제공하려면 `agentEdit: true`와 프로젝트 편집 권한이 모두 필요하다. 페이지가 다른 곳에서 수정되면 덮어쓰지 말고 최신 내용을 확인한 뒤 다시 선택한다.

## 여러 페이지와 컴포넌트

루트 정의는 `entries`다. `pages`에 `{id,name,fields,view?}`를 최대 7개 추가하면 새 페이지에 각각 별도 유형으로 나타난다. 프로젝트 안에서 같은 패키지의 다른 유형을 참조하는 필드는 `{"type":"reference","key":"task","label":"작업","target":"entries","display":"title"}`처럼 정의한다. 값은 대상 항목의 UUID이고 화면에는 대상 페이지 이름과 표시 필드가 나온다. 선택기는 처음 500개와 현재 사용 중인 대상을 보여 준다. CLI에서는 그 밖의 대상도 UUID로 입력할 수 있다. 참조 순환과 연결된 대상 페이지 삭제는 거부한다.

- `view.blocks`는 2~10개다. `{"type":"form"}`과 `{"type":"collection"}`을 각각 한 번씩 배치하고 원하는 순서로 `{"type":"text","text":"안내"}`, `{"type":"metric","label":"합계","op":"sum","field":"total"}`을 조합한다. 지표는 화면 검색과 무관하게 전체 항목을 기준으로 계산한다. `count`에는 field를 생략하고 `sum`과 `average`에는 숫자 필드를 쓴다.
- `view.computed` 예: `[{"key":"total","label":"합계","left":"units","right":"price","op":"multiply"}]`. 두 숫자 입력 필드에 대해 최대 4개를 계산한다. `add`, `subtract`, `multiply`, `divide`를 지원하고 0으로 나눈 결과는 null이다. 결과는 공통 조회에 포함되지만 저장 입력에는 넣지 않는다.
- `when: {"field":"done","equals":false}`를 지표에 지정하면 일치하는 항목만 집계한다. 안내는 하나라도 일치할 때 표시된다. 빠른 작업의 조건은 항목마다 화면과 서버에서 검사한다. `view.visibility`는 `[{"field":"notes","when":{"field":"done","equals":false}}]`처럼 상세 필드만 숨긴다. 접근 제어가 아니다.

### 상태와 피드백

[검토 목록 예제](../examples/review.orbit.json)를 JSON 편집기에 붙여 넣어 시험한다. `view.blocks`에 다음 표시 전용 블록을 추가할 수 있다. 아무 블록도 저장이나 앱 권한을 바꾸지 않는다.

| 블록 | 입력과 동작 |
| --- | --- |
| `status` | `text`와 선택적인 `tone`. 상태의 이름도 글자로 적는다. |
| `notice` | `text`와 선택적인 `tone`. 조건이 성립할 때 나타나는 짧은 안내다. |
| `progress` | `label`과 필수 `when`. 전체 항목 중 조건을 만족한 개수를 표시한다. 보기의 검색·필터와 무관하며 비어 있으면 0 / 0이다. |
| `disclosure` | `label`을 누르면 `text`(최대 2,000자)를 펼치고 다시 누르면 접는다. |

`tone`은 `neutral`, `info`, `success`, `warning`, `danger` 중 하나다. 상태와 안내는 최대 300자다. 진행률 이외의 블록은 선택적으로 `when`을 넣어 일치하는 항목이 있을 때만 표시한다. HTML·클래스·실행 코드를 받지 않는다. 표시와 동작 줄이기 설정은 [HTML 앱 UI](app-platform.md#공용-ui)와 공유한다.

## AI 초안과 권한

프로젝트의 **설정 → 앱 관리 → AI 초안**에서 모델을 사용할 대화와 원하는 기능을 지정한다. 수정 요청은 현재 정의도 모델에 보낸다. 실행마다 별도 작업 폴더와 Durable 세션을 쓴다. 프로젝트 지침·기존 대화·페이지 내용·확장과 도구는 제공하지 않는다. 실제 Pi 모드에서는 모델 비용이 발생할 수 있다. 검증한 초안에서 **초안 미리보기**를 열어 기존 버전과 변경점을 비교한다. 요청만으로 설치·업데이트하지 않는다. 실제 사용자의 승인 버튼과 동일한 호스트 권한을 가진 로컬 CLI를 구분해야 한다.

```sh
orbit plugin draft Moonlight THREAD '이름과 상태를 카드로 보여 줘'
orbit plugin draft Moonlight THREAD '완료 항목 수를 보여 줘' --app checks
orbit plugin drafts Moonlight REQUEST
orbit plugin access Moonlight checks --current 2 --json '{"revision":"REVISION","access":"read"}'
```

초안 명령은 `studio.generate`를 제출하며 결과는 `GET /api/plugins/drafts?project=PROJECT&request=REQUEST`에서 확인한다. request를 생략하면 최근 12개다. `plugin.access`의 revision은 `plugin list`에서 조회한다. `inherit`는 기존 프로젝트·패키지 규칙, `off`는 봇의 앱 검색과 접근 차단, `read`는 조회만, `edit`는 편집 상한이다. `edit`에서 `operations:["complete"]`처럼 작업 이름 목록까지 지정하면 그 동작만 허용하며 페이지 생성·이름 변경도 차단한다. 프로젝트 권한이나 패키지의 `agentEdit`를 높이지는 않는다. 설치본 정의나 권한이 바뀌면 실행 중인 봇은 새 요청 전까지 편집할 수 없다.

## 검토와 설치

프로젝트의 **설정 → 앱 관리 → JSON**에 JSON을 붙여 넣고 **미리보기**를 누른다. 입력과 수정은 미리보기에서만 반영된다. 대상 프로젝트와 봇 편집 범위를 검토한 뒤 처음 설치하면 기본 페이지도 함께 열린다. **앱 추가**에서 같은 앱의 다른 페이지를 만들 수 있다. 샘플 데이터는 복사하지 않는다.

CLI 예시에서 `DIGEST`는 검토한 `preview`의 `digest` 값으로 바꾼다. 예시는 위의 두 필드 정의를 기준으로 한다. 최초 설치에는 버전 1, 화면 업데이트에는 버전 2 파일을 사용한다.

```sh
orbit plugin install Moonlight checks.json --approve DIGEST
orbit plugin list Moonlight
orbit thing create Moonlight checks entries '출시 확인'
orbit thing actions PAGE_ID
orbit thing apply PAGE_ID REVISION add --json '{"title":"로그인","result":"확인 전"}'
```

설치만으로 페이지나 요청이 생성되지 않는다. `entries`가 페이지 생성용 기능 ID다. `update` 입력은 `{"id":"항목 UUID","values":{...전체 필드...}}`다. 수정마다 최신 revision이 필요하다. [공통 조회와 권한](project-apps.md) 규칙이 동일하게 적용된다.

- `agentEdit:false`면 봇의 항목 추가·수정은 불가하다. `true`여도 프로젝트 편집 권한과 실행 시작 시점의 허용된 정의가 일치해야 한다. 조회와 기존 페이지 생성·이름 변경은 프로젝트 권한을 따른다. 실행 중 새로 허용한 필드 편집은 다음 실행부터 적용한다.
- digest는 검토한 정규화 JSON과 설치본의 일치 여부를 검사한다. 서명이나 사용자 인증이 아니다. 호스트 CLI·API 접근 권한이 있으면 관리 명령도 가능하다. `bash` 등 코딩 도구를 허용할 때는 이 차이를 고려한다.

## 업데이트·중지·복원

**설정 → 플러그인**에서 프로젝트를 선택하면 **설치 관리**가 먼저 열린다. 프로젝트의 **설정 → 앱 관리 → 설치 관리**에서도 설치한 플러그인의 버전과 봇 권한을 확인하고 중지하거나 복원한다. 이미 설치한 앱의 페이지를 추가하려면 **설정 → 앱 관리 → 앱 선택**에서 앱과 페이지 이름을 고른다.

```sh
orbit plugin install Moonlight checks-v2.json --current 1 --approve V2_DIGEST
orbit plugin disable Moonlight checks --current 2
orbit plugin show Moonlight checks 1
orbit plugin restore Moonlight checks 1 --current 2 --approve V1_DIGEST
```

`version`은 설치 이력의 최댓값보다 큰 양의 정수다. `--current`는 현재 설치된 버전이며 최초 설치만 0이다. 비활성화하면 페이지·데이터·이력은 남지만 목록과 조회·조작에서 제외된다. `show`로 대상 버전의 정의와 권한을 확인한 뒤 `restore`로 재활성화하거나 이전 버전으로 돌아간다. 복원은 정의만 바꾸고 항목은 되돌리지 않는다. 사용 중인 필드는 명시적 이전 계획 없이 바꿀 수 없다. 아래에서 지원하지 않는 변환은 새 ID로 별도 설치한다. 페이지가 없는 앱의 `orbit app remove PROJECT ID`는 버전 이력도 삭제한다.

## 필드 이전

기존 데이터가 있다면 새 버전의 필드 정의와 함께 루트에 다음 계획을 넣는다. 기존 필드의 키만 변경하거나, 고정된 기본값으로 필드를 추가할 수 있다. 이름을 바꾼 필드를 참조하는 화면 정의도 함께 수정한다.

```json
{"from":2,"steps":[{"type":"rename","action":"entries","field":"title","to":"subject"},{"type":"add","action":"entries","field":"done","value":false}]}
```

위 객체는 `migration`의 값이다. 설치 중 한 행이라도 이전할 수 없으면 페이지와 버전 변경을 모두 취소한다. 이전 단계가 연결된 버전끼리 복원한다. 추가 필드 값이 이미 기본값과 다르면 데이터 유실을 막기 위해 역방향 복원을 거부한다. 기존 페이지 유형 삭제, 임의 변환 코드와 필드 삭제는 지원하지 않는다.

## API

`X-Orbit-Client: 1`과 POST의 `Content-Type: application/json`이 필요하다. `POST /api/plugins/preview`는 패키지 자체를 받는다. `GET /api/plugins/installed?project=PROJECT`와 `GET /api/plugins/release?project=PROJECT&id=ID&version=VERSION`은 각각 설치 이력과 특정 버전의 검토 결과를 반환한다. 변경은 `POST /api/commands`의 `plugin.install`(project, manifest, current, approve), `plugin.disable`(project, id, current), `plugin.restore`(project, id, version, current, approve)로 처리한다. `GET /api/plugins`는 계속 내장 플러그인 목록이다.
