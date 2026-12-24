# 프로젝트 이벤트와 규칙

프로젝트 **설정 → 활동 → 이벤트 규칙과 변경 이력**에서 새 규칙을 만들고 최근 실행을 확인한다. 규칙은 프로젝트마다 32개까지 등록할 수 있다. 중지하면 해당 규칙에서 아직 승인 또는 실행을 기다리던 요청은 취소된다. 이미 시작한 실행은 대화에서 따로 중단한다. 규칙을 삭제하려면 먼저 중지한다.

```sh
orbit audit Moonlight                       # 최신순 50개
orbit events Moonlight 0                    # 순번 0 다음부터 시간순 50개
orbit rules Moonlight
orbit rule add Moonlight --json '{"name":"확인 요청","topic":"page.changed","page":"PAGE_UUID","operation":"finish","when":{"field":"done","equals":true},"effect":{"type":"bot","thread":"BOT_UUID","approval":true,"prompt":"후속 검토 절차를 제안해 줘."}}'
orbit rule pause Moonlight RULE_UUID REVISION
orbit rule resume Moonlight RULE_UUID REVISION
orbit rule remove Moonlight RULE_UUID REVISION
```

모든 GET에는 `X-Orbit-Client: 1`이 필요하다. `GET /api/audit?project=Moonlight`는 최신순이다. 더 이전 내역은 `before=SEQ`, 증분 구독은 `after=SEQ`를 사용한다. 두 방향을 섞지 않는다. `next`가 있으면 같은 방향으로 이어 읽는다. 증분 구독자는 마지막으로 처리한 `seq`를 저장하고, `/api/events`의 변경 신호를 받을 때 이어 읽는다. 신호가 합쳐지거나 연결이 끊겨도 순번으로 재개할 수 있다. `GET /api/rules?project=Moonlight`는 설정과 최근 전달 상태다. 수정은 `POST /api/commands`에 `rule.add`(project, request UUID, rule), `rule.toggle`(project, id, revision, enabled), `rule.remove`(project, id, revision)를 보낸다.

## 구독 조건

`page.created`, `page.changed`, `page.renamed`, `page.removed`, `message.received`, `run.done`, `run.failed`, `plugin.install`, `plugin.disable`, `plugin.restore`, `agent.done`, `agent.failed` 중 하나를 선택한다. `app`, `action`, `page`, `thread`는 이벤트에 포함된 해당 ID와 일치해야 한다. `page.changed`에서 `operation`은 작업 ID이고 `when`은 바뀐 항목의 필드와 값이 일치하는지 확인한다. 변경된 항목을 식별하지 못하면 필드 조건은 만족하지 않는다. 프로젝트 메시지 접수는 직접 요청 한 건을 가리키며 내부 후속 요청은 포함하지 않는다.

## 전달과 재실행

- `bot`은 같은 프로젝트의 담당 봇에 별도 세션으로 요청한다. 봇과 프로젝트 지침, 규칙에서 정한 요청, 이벤트 식별자만 사용한다. 원본 대화·결과 본문, 작업 페이지 도구, 코딩 도구, 브라우저와 네이티브 앱 조작은 제공하지 않는다. 기본 화면은 승인 대기이며 `approval:false`를 직접 선택하면 자동 실행되고 모델 비용이 발생할 수 있다. 한 규칙에 처리 중인 요청이 있으면 추가 요청을 만들지 않는다.
- `plugin`은 같은 프로젝트의 앱이 `background:true`로 선언한 메서드를 호출한다. **앱 서버 작업 실행**에서 설치된 페이지와 동작을 고른다. 예: `{"type":"plugin","page":"DEST_UUID","method":"record","release":"RELEASE_UUID"}`. 서버가 발급한 이벤트 메타데이터만 `input.event`로 받는다. 활성 버전이 바뀌거나 대상이 삭제되면 실행을 차단한다. 새 버전에 맞춰 규칙을 다시 연결한다. 실행 결과는 해당 앱의 비공개 저장소에 남고 새 규칙을 연쇄 실행하지 않는다.
- `append`는 같은 프로젝트의 다른 `records` 페이지에 한 항목을 추가한다. 예: `{"type":"append","page":"DEST_UUID","values":{"done":false},"copy":{"title":"summary"}}`. 고정 값과 `대상 필드:원본 필드` 대응으로 모든 필드를 채운다. 복사에는 `page.changed`와 특정 원본 페이지가 필요하다. 호스트가 승인한 규칙으로서 이후에는 추가 승인 없이 작동한다. 대상 정의가 바뀌거나 값이 맞지 않으면 전달만 취소하고 원본 변경은 유지한다. 정의가 바뀐 규칙은 재검토해 다시 만든다.
- 원본 쓰기와 이벤트 및 전달 결과는 한 SQLite 트랜잭션에 들어간다. 동일한 메시지 요청과 이미 처리한 도구 호출은 중복 전달하지 않는다. 후속 쓰기는 원인 순번과 함께 기록하되 다시 규칙을 실행하지 않는다. 후속 봇의 완료도 추가 규칙을 실행하지 않는다. 외부 모델 제공자의 부수 효과까지 정확히 한 번 처리한다고 보장하지 않는다.
- 이력은 발생 시각·프로젝트·작업·주체 유형·식별자·revision 등 메타데이터만 기록한다. 메시지·항목·답변 원문은 이력에 복사하지 않는다. 프로젝트 ID, 앱 ID와 작업 이름은 보인다. 원본 데이터와 규칙 본문은 별도 테이블에 있다. 이 기록은 로컬 운영용이며 변경 불가한 외부 감사 저장소가 아니다.
