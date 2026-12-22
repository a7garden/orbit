# orbit

Mac에서 실행되는 개인용 Pi 워크스페이스다. 직원은 한 대화를 이어 쓰고, 프로젝트에서는 같은 폴더에 대화를 여러 개 열 수 있다. Mac 앱과 웹, CLI는 같은 호스트와 SQLite 기록을 본다. 원본 폴더를 옮기거나 Git worktree를 만들지 않는다.

## 실행

macOS Apple Silicon, Node 26.15.x, npm, Xcode가 기준이다. npm 스크립트는 저장소에 설치한 Node 26.15.1을 사용한다. 시스템 Node를 교체할 필요가 없다.

```sh
npm ci
npm run build
npm run build:mac
npm run preview:mac
```

- **미리보기**: 마지막 명령은 임시 폴더의 Pi Roam과 고정 응답을 보내는 로컬 테스트 모델, Mac 앱을 시작한다. 실제 모델을 부르지 않는다. 브라우저는 실제 Chrome이므로 테스트용 정보만 사용한다. 서버를 종료하면 미리보기 데이터가 사라진다. Mac 앱 없이 보려면 `npm run preview`.
- **관리 전용**: `npm start`. 브라우저에서 http://127.0.0.1:47821/ 을 연다. 직원, 지침, 자동화를 저장하지만 메시지나 예약 업무를 실행하지 않는다.
- **실제 업무**: [모델을 먼저 설정](docs/host.md)하고 `npm start -- --roam --desktop`. 이 명령은 전용 Pi를 시작하고 `.build/orbit.app`을 연다. Mac 앱을 닫아도 호스트는 계속 실행된다. 수동 호스트는 터미널에서 Ctrl+C로 종료한다.
- **다른 포트**: `--port 47822`. 실행 중인 호스트에 Mac 앱만 연결하려면 `open -n .build/orbit.app --args --port 47822`. 호스트를 중복 실행하지 않는다.
- **로컬 진단**: `npm run --silent cli -- doctor`. 로컬 파일과 Cua CLI 설치 여부만 확인한다. 인증이나 권한이 있다는 뜻은 아니다.

## 처음 할 일

1. 사이드바 프로젝트 옆 레이어 아이콘으로 그룹을 만든다. 그룹을 열어 하위 그룹과 Mac의 기존 폴더를 연결한다. 설정 → 공유 규칙에서 여러 프로젝트에 공통으로 쓸 지침을 만든다.
2. 직원 옆 +로 이름과 역할을 적는다. 특정 프로젝트에 배정하거나 전용 폴더를 쓴다. 다른 폴더로 이동해 기존 세션의 문맥을 섞지 않도록 작업 위치는 생성 후 고정한다. 이름과 역할은 바꿀 수 있다.
3. 채팅과 터미널은 같은 직원 또는 프로젝트 대화를 사용한다. 터미널은 Pi의 기본 TUI를 복제하거나 OS 셸을 주는 대신, Pi Env PTY에서 `orbit chat` 클라이언트를 실행한다. `/exit`로 빠져나온다.
4. 자동화에서 담당자, 업무 지시, 한국 시간 기준 일정과 실행 전 승인 여부를 설정한다. 승인 요청은 받은함에서 정확한 지시와 지침을 검토한다. 결과와 실패는 받은함 및 작업 기록에서 확인한다. 직접 실행도 같은 승인 규칙을 따른다.
5. 브라우저를 열면 해당 대화만의 별도 Chrome 프로필이 시작된다. 직접 조작이 기본이다. 제어를 허용하면 현재 페이지의 제목·링크·버튼 확인, 버튼이나 링크 클릭, 스크롤을 Pi CLI로 요청할 수 있다. 입력은 직접 한다. 탭이나 페이지 이동, 회수, 패널 종료 또는 5분 경과 시 허용이 끝난다. 채팅 보기로 접으면 허용 시간이 유지된다.

## CLI

```sh
npm run --silent cli -- staff
npm run --silent cli -- projects
npm run --silent cli -- chat <대화-ID>
npm run --silent cli -- send <대화-ID> "오늘의 진행 상황을 요약해줘"
npm run --silent cli -- automations
npm run --silent cli -- run <자동화-ID>
npm run --silent cli -- inbox
npm run --silent cli -- command --json '{"type":"group.add","id":"Game Studio","parent":null,"instructions":"음소거 후 테스트"}'
```

`<…>`는 실제 ID로 바꾼다. `--port`를 붙여 다른 로컬 호스트를 선택할 수 있다. 메시지·결과 등 민감한 데이터가 포함될 수 있으므로 CLI 출력과 셸 기록을 공유하지 않는다. 입력 계약은 [shared/model.ts](shared/model.ts), 경계와 복구는 [docs/host.md](docs/host.md)를 참조한다.

## 검증

```sh
npm run check
npm test
npm run test:roam
node_modules/.bin/node node_modules/.bin/pi-roam plugin check ./roam --json
npm run build
npm run build:mac
npm run --silent host:plist -- --roam | plutil -lint -
```

`test:roam`은 가짜 세션 ID를 쓰지 않는다. 임시 홈에서 실제 Pi Roam 프로세스와 로컬 응답 모델을 시작하고 승인한 업무를 처리한 뒤, 서버 전체를 재시작해 같은 세션에서 다음 메시지와 답변을 확인한다. 실제 모델 품질이나 로그인, 원격 기기 연결, macOS 권한은 별도 검증 대상이다.
