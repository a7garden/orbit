# orbit 호스트 운영

## 실행 경계

- `server/main.ts`가 HTTP, 터미널·브라우저 WebSocket, Pi 자식 프로세스와 스케줄러를 소유한다. 웹과 로컬 개발용 Swift 앱은 표시 계층이다. Mac 앱은 웹 자산이나 Node를 내장하지 않으며 배포용 서명·공증본이 아니다.
- 운영 루트는 `~/.orbit`이다. `--data <폴더>`로 분리할 수 있다. 같은 데이터 폴더에 두 호스트가 접근하지 못하도록 SQLite 잠금을 잡는다. `pi/server.sock` 경로는 macOS에서 103바이트 이내로 둔다.
- `orbit.sqlite`: 직원, 프로젝트, 규칙, 자동화, 지시와 최종 답변, 실행·승인 기록. `pi/`: 별도 Pi의 실제 세션과 설정. `staff/<ID>/`: 프로젝트 없는 직원의 작업 위치. `spaces/<ID>/`: 브라우저 프로필. 후자의 로그인 데이터나 개인 문서를 복사해 다른 환경에서 재사용하지 않는다. 개인 Chrome 또는 Orca 프로필을 가져오지 않는다.
- 시스템 프롬프트나 그룹 지침은 샌드박스가 아니다. Pi는 호스트 사용자로 실행되며 파일·셸 도구를 가질 수 있다. 실행 전 승인은 Pi에 요청을 보낼지 결정할 뿐, 실행 중 개별 도구·게시·구매를 가로채는 보안 경계가 아니다. 운영 계정 연결 전 별도의 도구 제한과 승인 설계가 필요하다.
- 모든 로컬 프로세스를 신뢰하는 단일 사용자 Mac용이다. 로컬 API와 Roam 소켓을 다른 사용자가 쓰는 머신이나 인터넷에 노출하지 않는다. 서비스가 사용하는 파일, 설정, 요청 원문과 로그를 저장소에 넣지 않는다.

## 이 Mac의 Pi 사용

`--pi`는 직원과 프로젝트 대화별로 `~/.orbit/sessions/<UUID>/`를 만들고 요청마다 `~/.local/bin/pi --mode rpc --session-dir … --session-id …`를 실행한다. 인증과 모델은 Pi가 직접 결정한다. 기존 대화의 세션을 가져오거나 인증 파일을 복사하지 않는다. 활성 요청이 없으면 별도의 Pi 프로세스를 상주시킬 필요가 없다. 직원과 예약 업무는 같은 Pi 계정의 한도와 권한을 사용한다. 메뉴에서만 지정한 일시적인 모델 선택이나 다른 세션에서만 켠 확장 상태까지 복제되지는 않는다.

Pi가 보고한 세션 ID와 기존 대화 유무를 확인한 뒤 요청을 전달한다. 대화형 확장 창은 자동 승인하지 않고 취소한다. `agent_end`가 아니라 재시도까지 끝난 `agent_settled`를 기다린다. 오류가 발생하면 기존 Pi에서 로그인을 확인한다. 중단된 요청의 처리가 불확실하면 자동 재전송하지 않는다. 이미 세션이 연결된 DB를 `--roam`과 `--pi` 사이에서 전환할 수 없다.

## 설치본 관리

- 앱: `/Applications/orbit.app`, 명령: `~/.local/bin/orbit`, 운영 코드: `~/.local/share/orbit/host`. 코드는 빌드 시점의 복사본이다. 저장소의 소스 변경, 브랜치 전환 및 npm 재설치는 실행 중인 호스트에 반영되지 않는다.
- 자동 시작: `~/Library/LaunchAgents/local.orbit.host.plist`. 사용자 로그인 시 시작된다. 로그아웃 및 Mac의 잠자기 중에는 가용성을 보장하지 않는다. `launchctl print gui/$(id -u)/local.orbit.host`로 확인한다. 로그는 `~/.orbit/logs`에 있다. plist와 진단 출력에는 개인 접속 정보가 있으므로 공유하지 않는다.
- 중지: 진행 중인 업무를 먼저 확인한 뒤 `launchctl bootout gui/$(id -u)/local.orbit.host`. 재등록: `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/local.orbit.host.plist`. 일반적인 프로세스 종료만으로는 KeepAlive 때문에 재시작한다.
- 설치본 갱신: 다른 폴더에서 `npm ci --omit=dev`로 실행 의존성을 준비한다. 검증된 `node_modules/.bin/node`의 실제 실행 파일, `server/`, `shared/`, `roam/`, `workspace.ts`, `dist/`, `package.json`, `package-lock.json`, `mac/agent.ts`를 같은 상대 경로에 둔다. 중지 후 운영 코드만 교체하고 `~/.orbit`과 Pi 설정은 유지한다. 앱과 `mac/orbit`은 각각 별도로 업데이트한다.
- Tailscale Serve 전용 HTTPS 포트는 8447이다. `orbit url`로 주소를 확인한다. 원격 연결만 끄려면 해당 포트가 여전히 orbit 전용임을 확인하고 `tailscale serve --https=8447 off`를 실행한다. 다른 서비스를 지우는 reset 명령은 사용하지 않는다.
- Cua: `cua-driver permissions status`로 확인한다. 필요하면 소유자가 `cua-driver permissions grant`를 실행하고 시스템 설정에서 CuaDriver의 손쉬운 사용과 화면 기록을 승인한다. orbit 설정 → 도구 다시 확인을 누른다. 두 권한이 모두 확인되어야 앱 조작 요청을 시작하며, 실행 직전에 다시 검사한다. 권한은 앱 조작에만 필요하다.

## 전용 Pi 설정 (선택 사항)

`npm start -- --roam`은 기본 Pi나 Orca 봇을 변경하지 않고 `~/.orbit/pi`로 Pi Roam 1.11.0을 시작한다. 서버가 시작할 때 이 저장소의 `roam/`을 해당 Pi의 전용 플러그인 위치로 복사한다. 그 복사본을 직접 수정하지 않는다. Pi의 서버 명령 소켓 전송 형식은 버전 의존적이므로 업데이트 전 통합 테스트를 돌린다.

모델을 설정하려면 서버를 정지한 상태에서 전용 Pi의 `models.json`과 `pi.json`을 준비한다. 아래는 **별도로 준비된 로컬 호환 모델**의 예시이며, 실제 엔드포인트와 모델 ID에 맞춰 수정해야 한다. 기본 Pi의 구독 인증을 자동 승계하지 않는다. 실제 서비스는 [Roam provider 설정](https://github.com/earendil-works/pi/blob/main/apps/roam/plugins/providers/README.md)에 따라 공급자와 환경 변수 참조를 지정한다. 키나 토큰을 코드에 적지 않는다.

`~/.orbit/pi/models.json`:

```json
{
  "providers": {
    "local": {
      "baseUrl": "http://127.0.0.1:11434/v1",
      "api": "openai-completions",
      "apiKey": "$ORBIT_LOCAL_MODEL_KEY",
      "models": [{"id":"my-model","name":"Local model","contextWindow":32000,"maxTokens":2048}]
    }
  }
}
```

`~/.orbit/pi/pi.json`:

```json
{
  "kinds": {
    "pi.sessions.defaults": {
      "value": {
        "model": {"provider":{"thing":"pi.providers.compatible:local"},"model":"my-model","thinking":"off"}
      }
    }
  }
}
```

전용 Pi가 올라왔다는 표시만으로 모델이 준비된 것은 아니다. 도구가 필요 없는 짧은 대화부터 시험한다. 서버가 Cua Driver와 두 macOS 권한을 확인하면 실제 모델 모드에서만 메시지별 Mac 앱 요청을 표시한다. 이 기능은 지정 앱과 Cua CLI 사용 지시를 요청에 포함하고 별도 승인을 요구한다. 드라이버를 내장하거나 운영체제 권한을 자동 설정하지 않는다. 앱·창 단위의 강제 격리나 잠금 해제 기능은 없다. MCP 서버를 추가하지 않는다.

## 상시 실행과 원격 웹

- 상시 실행에 쓸 launchd 설정은 `npm run --silent host:plist -- --pi`로 출력한다. `--tailnet`을 추가하면 아래 두 환경 변수의 현재 값을 포함하므로 사용자 전용 파일로 저장한다. 먼저 `~/.orbit/logs`를 사용자 전용으로 생성한다. 생성기는 설치·시작하지 않는다. 프로젝트와 Node 경로를 검토한 뒤 관리자가 전용 LaunchAgent로 등록한다. 사용자 로그인 세션에서만 동작하며, 앱 창과 독립적이다. 수동으로 실행한 호스트와 중복 기동하지 않는다.
- 기본 접속은 `127.0.0.1`이다. 별도로 관리하는 Tailscale Serve에서만 전달할 수 있도록 선택적 수신 검사를 제공한다. 연결 전 기존 Serve 매핑과 포트 충돌을 확인하고 이 앱만을 위한 HTTPS 호스트와 포트를 지정한다. Serve가 원래 Host, HTTPS 전달 정보 및 인증된 사용자 헤더를 보존하는지 확인한다.
- `ORBIT_SERVE_HOST`: 원래 요청 Host와 동일한 `machine.tailnet.ts.net[:포트]`. `ORBIT_SERVE_LOGIN`: 허용할 단일 사용자 로그인명. 둘 다 필요하다. 미리보기에서는 설정을 무시한다. 앱은 HTTP, 이벤트, 소켓에 같은 정책을 적용한다. 로컬의 신뢰할 수 있는 Serve 프록시와 제한된 tailnet만 전제한다. Funnel, 공유 프록시, 공용 도메인 및 임의 포트 노출은 대상이 아니다. 원격 연결에는 실제 기기별 검증이 더 필요하다.

## 동작과 복구

- 직원과 프로젝트 대화는 각각 고정된 Orbit ID를 가지며 최초 실행 시 선택한 런타임의 실제 세션을 한 번 연결한다. 대화당 한 요청만 실행하고, 동시에 최대 세 대화까지 처리한다. 역할 → 전체 → 상위 그룹부터 하위 그룹 → 공유 규칙 → 프로젝트 위치 순서로 요청 문맥을 보관한다. 폴더의 AGENTS.md는 Pi 자체 설정을 따른다. Orbit이 원본을 덮어쓰지 않는다.
- 실행 시각은 한국 시간 기준이다. 수동, 한 번, 매일, 평일, 매주를 지원한다. 예약 중단 기간에 밀린 여러 차수는 한 번으로 합치며 이미 승인 대기 또는 처리 중인 동일 예약은 중복 생성하지 않는다. 일정과 대기열 기록은 같은 트랜잭션에서 바꾼다. 직원 일시 정지는 기존 실행을 강제 종료하지 않는다. 보관 전 진행·대기 요청을 정리해야 하며 복원 후 예약은 직접 재개한다.
- 자동화 수정은 이전 미실행 요청을 취소한다. 검토 중 역할·지침이 바뀌면 반려 후 다시 요청한다. 실행 중 서버가 재시작되면 Roam 모드는 기존 세션 결과를 조회한다. 로컬 Pi 모드는 이전 프로세스의 응답을 확정할 수 없어 대화를 정지한다. 제출 여부가 불분명하거나 요청 ID에 맞는 답변이 없으면 자동 재시도 대신 대화를 정지한다. 작업 기록과 Pi의 실제 상태를 대조한 다음 재개한다.
- 최근 메시지를 우선 불러오며 이전 대화는 더 보기로 조회한다. 채팅의 표시 계층은 모든 도구 호출 로그가 아니라 지시와 최종 답변을 보관한다. 터미널은 같은 대화의 텍스트 뷰이지 임의의 호스트 셸이 아니다.
- 업데이트 전 호스트를 정상 종료하고 운영 루트를 사용자 전용 보호 위치에 백업한다. SQLite 파일만 복구하면 Pi 세션 연결이 어긋날 수 있다. 복원 시 서버가 정지된 상태에서 동일 세대의 설정·DB·Pi 데이터를 함께 사용한다. 미리보기나 검증은 운영 루트를 사용하지 않는다.
