# 외부 코딩 에이전트

Orbit은 Durable 세션을 외부 CLI 형식으로 변환하지 않는다. `orbit agents`에서 이 터미널이 찾은 Pi CLI·Claude Code·Codex 경로를 확인한다. 각 CLI는 사용자가 직접 설치하고 로그인해야 한다. 실제 실행에는 각 계정의 사용료와 권한이 적용된다.

## 터미널과 검토 요청

- `orbit code PROJECT pi|claude|codex`는 프로젝트 폴더에서 기존 대화형 프로그램을 실행한다. 시작·종료·종료 코드만 기록한다. 표준 입출력, 외부 대화 내용과 세션 ID는 수집하지 않는다. 사용자가 따로 실행한 프로세스는 추적하지 않는다.
- 프로젝트 **설정 → 외부 에이전트**에서 검토 요청과 선택적 공유 페이지를 지정한다. 요청은 대기열에만 쌓인다. 페이지를 공유하려면 프로젝트 조회 권한이 필요하며 패키지 차단, 다른 프로젝트, 변경된 revision, 실시간 대화·실행 목록 및 프롬프트는 거부한다. 저장된 페이지 정의와 항목은 64 KiB까지 보낸다. 제출 후 권한과 revision을 다시 검사한다. 이미 외부 서비스에 전달된 내용은 취소로 회수되지 않는다.
- 검토할 내용과 **세션 이력**을 확인한다. 호스트 Mac에서만 아래 실행 명령을 입력한다. 웹이나 봇에 임의의 실행 파일·셸·인수를 선택할 수 있는 API를 제공하지 않는다. preview 모드에서는 외부 실행이 차단된다.

```sh
orbit agent delegate Moonlight codex --json '{"prompt":"저장 충돌 처리 경로를 검토해 줘"}'
orbit agent list Moonlight
orbit agent review Moonlight ID
orbit agent work Moonlight ID --approve REVISION
orbit agent get Moonlight ID
orbit agent delegate Moonlight codex --json '{"prompt":"테스트도 살펴봐 줘","resume":"PREVIOUS_ID"}'
orbit agent delegate Moonlight claude --json '{"prompt":"이 결과를 검토해 줘","source":"COMPLETED_ID"}'
orbit agent forward Moonlight ID REVISION THREAD
```

`delegate`에 `page`, `pageRevision`을 함께 넣어 명시한 데이터만 첨부한다. `resume`은 같은 프로젝트·같은 CLI로 완료된 가장 최근 세션을 잇는다. `source`는 최종 답변만 새 요청에 첨부한다. `forward`는 같은 프로젝트 대화에 검토 승인 요청을 만든다. 승인 후 도구 없는 별도 세션에 답변을 데이터로 전달한다. 답변은 신뢰하지 말고 검토한다.

## 범위와 복구

검토 모드에서는 표준 입력으로 내용을 보내고 구조화된 최종 답변(최대 32,000자)과 세션 UUID만 저장한다. 중간 추론, 원시 도구 출력, stderr는 저장하지 않는다. Pi CLI는 확장·스킬·프롬프트·문맥 파일 검색을 끄고 읽기 도구만 사용한다. Claude Code는 safe mode와 읽기 도구, Codex는 read-only sandbox를 요청한다. 이 옵션을 모르는 버전은 제한을 낮추지 않고 실패한다. 프로젝트 폴더는 작업 위치이지 다른 파일이나 네트워크 접근을 차단하는 OS 샌드박스가 아니다. 로컬 CLI 자체가 신뢰할 수 있어야 한다. 대화형 모드는 에이전트 자체 설정을 따른다.

`orbit agent cancel PROJECT ID REVISION`은 대기 요청을 취소하거나 실행 중인 호출 터미널에 중단을 요청한다. 터미널은 SSE와 상태를 확인하고 직접 시작한 프로세스만 중지한다. 오프라인·장시간 응답 없음·중단 실패 시 터미널에서 상태를 확인한다. `orbit agent detach PROJECT ID REVISION`은 프로세스 종료를 보장하지 않으며 추적을 해제하고 결과를 미확인으로 표시한다. 호스트 재시작 시 미완료 작업도 미확인 처리한다. 자동 재전송하지 않는다.

API: `GET /api/agent-jobs?project=PROJECT[&before=ID]`, `GET /api/agent-jobs/ID?project=PROJECT[&brief=1]`, `POST /api/commands`의 `agent.delegate`, `agent.cancel`, `agent.detach`, `agent.forward`. `agent.start`와 `agent.finish`는 호출 터미널의 실행 상태 보고 전용이다. 작업 중복 획득과 잘못된 완료 보고는 거부한다. 로컬 API 접근 자체가 호스트 관리 권한이라는 전제는 동일하다.
