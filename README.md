# orbit

Mac에서 실행되는 개인용 Pi 워크스페이스다. 봇은 한 대화를 이어 쓰고, 프로젝트에서는 같은 폴더에 대화를 여러 개 열 수 있다. Mac 앱과 웹, CLI는 같은 호스트와 SQLite 기록을 본다. 원본 폴더를 옮기거나 Git worktree를 만들지 않는다.

## 설치된 Mac에서 사용

`orbit`을 실행하거나 응용 프로그램에서 orbit을 연다. `orbit url`은 이 Mac과 Tailscale용 주소를 표시한다. `orbit doctor`는 로컬 설치 및 Cua 권한을, `orbit state`는 호스트 연결을 확인한다. 이미 로그인한 Mac의 Pi를 쓰는 `pi` 모드에서는 별도 모델 설정이 필요 없다. 봇마다 대화가 분리되지만 같은 계정의 사용량을 쓴다.

새 작업 공간에는 메인 봇 **오빗**이 있다. 시작 안내에서 화면 모드를 고르고, 메인 봇과 대화하거나 기존 폴더를 연결한다. Mac 앱에서 폴더를 직접 선택할 수 있으며, 웹에서는 호스트 Mac의 경로를 입력한다. 일반 대화에 손쉬운 사용과 화면 기록 권한은 필요하지 않다. **설정 → Mac 권한**에서 나중에 연결해도 된다.

### 대화에서 시작하기

- 메인 봇에 “시장 조사와 글 교정을 맡을 봇 두 개를 제안해 줘”라고 요청한다. 카드마다 이름·역할·작업 위치·아이콘을 확인하고 필요한 것만 만든다. 봇과 프로젝트에는 기본 아이콘이 자동으로 지정된다.
- **스레드**에서 진행 중인 일과 대기 중인 일을 확인한다. **새 세션**은 기존 봇의 대화를 지우지 않고 독립된 대화를 만든다. 프로젝트 폴더를 공유해도 대화 기록은 별개다.
- 입력창에서 `/`를 누르면 명령 목록이 열린다. `/new`, `/threads`, `/terminal`, `/browser`는 orbit 화면을 연다. 로컬 Pi에서는 `/model`, `/usage`, Pi가 제공한 스킬과 프롬프트도 선택할 수 있다.
- **설정 → Pi와 대화**에서 Intelligence UI와 사용 한도 초기화 후 자동 이어가기를 설정한다. 차트, 체크리스트, 선택지, 비교표, 계산기는 허용된 형식만 표시한다. 선택한 답은 초안에 들어가며 자동 전송되지 않는다.
- **설정 → 터미널**에서 호스트의 Ghostty·Kitty 모양을 미리 보고 이 클라이언트에 저장한다. 셸 명령과 환경 변수는 가져오지 않는다.

Mac 앱은 호스트를 설치할 수 있는 번들을 포함한다. 기존 Pi 로그인, Chrome 및 공식 Cua Driver 앱은 시스템 설치본을 사용한다. [설치 및 복구 절차](docs/host.md)를 참고한다.

## 소스에서 실행

macOS Apple Silicon, Node 26.15.x, npm, Xcode가 기준이다. npm 스크립트는 저장소에 설치한 Node 26.15.1을 사용한다. 시스템 Node를 교체할 필요가 없다.

```sh
npm ci
npm run build
npm run build:mac
npm run preview:mac -- --port 47822
```

- **미리보기**: 마지막 명령은 임시 폴더의 Pi Roam과 고정 응답을 보내는 로컬 테스트 모델, Mac 앱을 시작한다. 실제 모델을 부르지 않는다. 브라우저는 실제 Chrome이므로 테스트용 정보만 사용한다. 서버를 종료하면 미리보기 데이터가 사라진다. Mac 앱 없이 보려면 `npm run preview -- --port 47822`.
- **관리 전용**: `npm start`. 브라우저에서 http://127.0.0.1:47821/ 을 연다. 봇, 지침, 자동화를 저장하지만 메시지나 예약 업무를 실행하지 않는다.
- **기존 Pi**: `npm start -- --pi --desktop`. 이 Mac의 `~/.local/bin/pi`가 직접 로그인과 모델 선택을 처리한다. Mac 앱을 닫아도 호스트는 계속 실행된다. 수동 호스트는 터미널에서 Ctrl+C로 종료한다.
- **별도 Pi Roam**: [전용 Pi 설정](docs/host.md)이 필요한 선택 모드다. `npm start -- --roam --data ~/.orbit-roam --desktop`을 사용하면 기존 Pi 세션과 분리할 수 있다.
- **다른 포트**: `--port 47822`. 실행 중인 호스트에 Mac 앱만 연결하려면 `open -n .build/orbit.app --args --port 47822`. 호스트를 중복 실행하지 않는다.
- **로컬 진단**: `npm run --silent cli -- doctor`. Pi 설치, Chrome, Cua Driver 버전과 macOS 권한을 확인한다. `roamModelConfig`는 별도 Roam 설정이며, 기존 Pi 로그인 여부와 무관하다.

## 처음 할 일

1. 사이드바 프로젝트 옆 레이어 아이콘으로 그룹을 만든다. 그룹을 열어 하위 그룹과 Mac의 기존 폴더를 연결한다. 설정 → 공유 규칙에서 여러 프로젝트에 공통으로 쓸 지침을 만든다.
2. 봇 옆 +로 이름과 역할을 적는다. 특정 프로젝트에 배정하거나 전용 폴더를 쓴다. 다른 폴더로 이동해 기존 세션의 문맥을 섞지 않도록 작업 위치는 생성 후 고정한다. 이름과 역할은 바꿀 수 있다.
3. 채팅과 터미널은 같은 봇 또는 프로젝트 대화를 사용한다. 터미널은 Pi의 기본 TUI를 복제하거나 OS 셸을 주는 대신, Pi Env PTY에서 `orbit chat` 클라이언트를 실행한다. `/exit`로 빠져나온다.
4. 자동화에서 담당 봇, 업무 지시, 한국 시간 기준 일정과 실행 전 승인 여부를 설정한다. 승인 요청은 받은함에서 정확한 지시와 지침을 검토한다. 결과와 실패는 받은함 및 작업 기록에서 확인한다. 직접 실행도 같은 승인 규칙을 따른다.
5. 브라우저를 열면 해당 대화만의 별도 Chrome 프로필이 시작된다. 직접 조작이 기본이다. 제어를 허용하면 현재 페이지의 제목·링크·버튼 확인, 버튼이나 링크 클릭, 스크롤을 Pi CLI로 요청할 수 있다. 입력은 직접 한다. 탭이나 페이지 이동, 회수, 패널 종료 또는 5분 경과 시 허용이 끝난다. 채팅 보기로 접으면 허용 시간이 유지된다.

## 대화와 작업 패널

- 사이드바에서 봇이나 프로젝트를 열면 위에 작업 탭이 생긴다. 탭을 닫아도 대화는 삭제되지 않는다. 입력 중인 초안은 창 안에서만 유지된다. `⌘K`로 대화를 찾고 `⌘J`로 오른쪽 패널을 열거나 닫는다.
- 프로젝트 이름 옆의 +로 같은 폴더에 새 대화를 만든다. 프로젝트 화면에서 대화 이름, 연결된 봇과 적용 지침을 관리한다. 파일 패널에서는 폴더를 이동하고 상대 경로를 복사할 수 있다. 파일 내용이나 숨김 항목, 심볼릭 링크는 표시하지 않는다.
- 봇 설정에서 캐릭터 9종 또는 심볼 18종을 고른다. 프로젝트 아이콘은 18종, 심볼과 아이콘의 색상은 10가지다. 직접 올린 PNG·JPEG·WebP(최대 8MB)는 가운데를 정사각형으로 잘라 96×96 PNG로 저장한다.
- 기존 Pi 모드에서는 답변이 작성되는 동안 공개 텍스트와 실행 중인 도구 이름을 볼 수 있다. 최종 답변의 코드와 표는 채팅에서 읽고 복사한다.

## CLI

```sh
npm run --silent cli -- bots
npm run --silent cli -- offers
npm run --silent cli -- accept <제안-ID>
npm run --silent cli -- dismiss <제안-ID>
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
npm run test:mac
npm run --silent host:plist -- --roam | plutil -lint -
```

실제 계정 검증은 별도 명령인 `npm run test:pi`로 실행한다. 도구를 끈 채 기본 모델에 짧은 요청 두 건을 보내므로 사용량이 발생한다. 임시 DB와 세션으로 첫 답변을 확인하고 엔진을 다시 열어 이전 메시지에만 담긴 임의 코드를 기억하는지 검증한다.

`test:roam`은 가짜 세션 ID를 쓰지 않는다. 임시 홈에서 실제 Pi Roam 프로세스와 로컬 응답 모델을 시작하고 승인한 업무를 처리한 뒤, 서버 전체를 재시작해 같은 세션에서 다음 메시지와 답변을 확인한다. 실제 모델 품질이나 로그인, 원격 기기 연결, macOS 권한은 별도 검증 대상이다.
