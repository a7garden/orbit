# 프로젝트 플러그인 SDK 1

Orbit을 다시 빌드하지 않고 프로젝트에 입력 폼과 목록을 추가한다. 사용자나 AI가 JSON으로 필드를 정의하면 내장 `records` 플러그인이 화면, 검증, 저장, 봇의 조회·편집 계약을 제공한다. 별도 JS, HTML, 셸 명령, 네트워크 요청, 외부 모듈을 담을 수 없다. 임의의 화면과 서버 로직이 필요하면 [신뢰된 내장 플러그인](architecture.md)으로 개발한다.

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

- `layout`은 `list` 또는 `cards`, `title`은 제목으로 쓸 필드 키다. 나머지는 선택 사항이다. `details`는 표시할 필드 키를 순서대로 지정한다. 생략하면 제목 이외의 모든 필드를 보여 준다. 빈 배열이면 제목만 표시한다.
- `search`는 이 페이지에 있는 모든 필드 값의 부분 문자열을 검색한다. `filterBy`와 `groupBy`에는 `choice` 또는 `flag` 키를 지정한다. 선택지는 선언한 순서, 체크박스는 아니요·예 순서다. `sort.direction`은 `asc` 또는 `desc`다. 숫자는 값으로, 선택지는 선언 순서로 정렬한다. 화면 검색·필터·정렬은 저장 순서와 에이전트 조회에 영향을 주지 않는다. 표시하지 않은 데이터도 권한이 있으면 읽을 수 있다.
- `actions`는 최대 4개다. 버튼 하나가 지정된 선택지 하나 또는 불리언 하나를 설정한다. 이미 같은 값이면 버튼이 비활성화된다. 작업 ID와 이름은 중복할 수 없다. `add`, `update`, `remove`, `delete`, `drop`, `run`은 예약어다. 식, 스크립트, 임의의 필드 대입은 지원하지 않는다.
- `orbit thing actions PAGE_ID`에서 동작을 확인하고 `orbit thing apply PAGE_ID REVISION complete --json '{"id":"항목 UUID"}'`로 실행한다. 변경할 값은 요청자가 아니라 설치한 패키지가 정한다. 봇에게도 제공하려면 `agentEdit: true`와 프로젝트 편집 권한이 모두 필요하다. 페이지가 다른 곳에서 수정되면 덮어쓰지 말고 최신 내용을 확인한 뒤 다시 선택한다.

## 검토와 설치

프로젝트의 **작업 페이지 → 플러그인 설치**에 JSON을 붙여 넣고 **미리보기**를 누른다. 입력과 수정은 미리보기에서만 반영된다. 대상 프로젝트와 봇 편집 범위를 검토한 뒤 설치하면 **새 페이지**에서 선택할 수 있다. 샘플 데이터는 복사하지 않는다.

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

```sh
orbit plugin install Moonlight checks-v2.json --current 1 --approve V2_DIGEST
orbit plugin disable Moonlight checks --current 2
orbit plugin show Moonlight checks 1
orbit plugin restore Moonlight checks 1 --current 2 --approve V1_DIGEST
```

`version`은 설치 이력의 최댓값보다 큰 양의 정수다. `--current`는 현재 설치된 버전이며 최초 설치만 0이다. 비활성화하면 페이지·데이터·이력은 남지만 목록과 조회·조작에서 제외된다. `show`로 대상 버전의 정의와 권한을 확인한 뒤 `restore`로 재활성화하거나 이전 버전으로 돌아간다. 복원은 정의만 바꾸고 항목은 되돌리지 않는다. 페이지가 하나라도 있으면 필드 변경을 거부한다. 이 경우 새 ID로 별도 설치한다. 페이지가 없는 앱의 `orbit app remove PROJECT ID`는 버전 이력도 삭제한다.

## API

`X-Orbit-Client: 1`과 POST의 `Content-Type: application/json`이 필요하다. `POST /api/plugins/preview`는 패키지 자체를 받는다. `GET /api/plugins/installed?project=PROJECT`와 `GET /api/plugins/release?project=PROJECT&id=ID&version=VERSION`은 각각 설치 이력과 특정 버전의 검토 결과를 반환한다. 변경은 `POST /api/commands`의 `plugin.install`(project, manifest, current, approve), `plugin.disable`(project, id, current), `plugin.restore`(project, id, version, current, approve)로 처리한다. `GET /api/plugins`는 계속 내장 플러그인 목록이다.
