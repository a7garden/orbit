# iPhone과 iPad에서 Orbit 사용하기

컴퓨터에서 실행 중인 Orbit에 연결하는 **iOS·iPadOS 17 이상용 앱**이다. Mac 앱을 닫아도 호스트 프로세스가 살아 있으면 사용할 수 있다. 호스트가 잠자거나 네트워크에서 끊기면 새 요청을 보낼 수 없다. Android 앱이나 홈 화면 웹 앱이 아니다.

[사용자 지원](mobile-support.md) · [개인정보 처리방침](mobile-privacy.md)

**연결 없이 둘러보기**는 실제 호스트 없이 기기 메모리에서만 실행한다. 대화, 시안 선택, 입력과 승인 결과는 예시다. 설정 → 체험 끝내기에서 모두 버린다. 실계정 로그인, 카메라, 푸시 권한 또는 비공개 네트워크 없이 심사자가 확인할 수 있다. 체험용 요청은 Swift의 호스트 전송 경로를 사용하지 않는다.

## 설치

1. Mac에서 저장소의 Node 버전과 의존성을 준비하고 Xcode, iOS Simulator 런타임, [XcodeGen](https://github.com/yonaskolb/XcodeGen)을 설치한다. 저장소 루트에서 `npm ci`, `npm run build:ios`를 실행한다. Xcode 27.0, XcodeGen 2.46.0에서 확인했다.
2. `open mobile/ios/Orbit.xcodeproj`로 열고 **Orbit** 앱 타깃에서 본인의 Team, 등록 가능한 고유 Bundle Identifier, 서명 프로필을 선택한다. 푸시를 쓰려면 해당 App ID와 프로필에 Push Notifications 권한이 있어야 한다. 푸시 없이 개인용으로 설치할 때는 로컬 프로젝트에서 `Code Signing Entitlements` 설정을 비울 수 있다.
3. 개발자 모드를 켠 테스트 기기를 선택해 **Run**으로 설치한다. 시뮬레이터 산출물 `.build/ios/Build/Products/Debug-iphonesimulator/Orbit.app`은 실제 iPhone에 설치할 수 없다. 실기기 서명과 Apple 계정 등록은 별도다.
4. 화면만 수정했다면 `npm run build:mobile` 후 Xcode에서 다시 빌드한다. Swift 파일을 추가했거나 프로젝트 설정을 바꾸었다면 `npm run build:ios`로 재생성한다. 이 명령은 [project.yml](../mobile/ios/project.yml)에서 프로젝트를 다시 만들므로 로컬 서명 설정도 다시 확인한다. 호스트를 업데이트해도 기기의 앱이 자동 교체되지는 않는다.

### App Store용 빌드

- 공식 iPhone·iPad 앱 식별자는 `dev.a7garden.orbit.mobile`이다. 소스에서 개인용으로 빌드할 때는 자신의 식별자와 팀을 사용한다. 공개 저장소에 Team ID, 프로파일, 인증서, 업로드 키 또는 계정 설정을 넣지 않는다.
- [프로젝트 설정](../mobile/ios/project.yml)의 `MARKETING_VERSION`과 `CURRENT_PROJECT_VERSION`을 확인한다. 이전에 업로드한 빌드 번호를 재사용하지 않는다. `npm run check`, 전용 iPhone·iPad 시뮬레이터에서 각각 `npm run test:ios -- <UDID>` 실행 후 Release 아카이브를 만든다.
- Xcode에서 대상 기기를 **Any iOS Device**로 선택하고 **Product → Archive**를 실행한다. App Store Connect용으로 내보낸 IPA를 기준으로 번들 ID, Apple Distribution 서명, 디버그 권한 비활성화, `aps-environment=production`, [개인정보 매니페스트](../mobile/ios/App/PrivacyInfo.xcprivacy)와 번들 UI를 확인한다. OS 제공 암호화 외 별도 암호화 기능을 도입하거나 SDK·데이터 흐름이 바뀌면 암호화 수출 규정과 개인정보 응답을 다시 검토한다.
- Apple Developer의 App ID 등록과 App Store Connect의 앱 레코드 생성은 별도다. 같은 팀과 번들 ID의 iOS 레코드에서 지원 및 개인정보 처리방침 URL, 스크린샷, 실제 기기 요구 사항과 심사 연락처를 확인한다. **Validate App** 후 배포하고 Apple의 빌드 처리가 끝나면 해당 버전에 빌드를 지정한다. IPA 생성, 업로드, 심사 제출, 공개 상태는 각각 확인한다.

## 연결과 회수

- [호스트의 Tailscale Serve 설정](host.md#상시-실행과-원격-웹)을 확인한다. 서버에 `ORBIT_SERVE_HOST`(예: `mac.tailnet.ts.net:8447`)와 `ORBIT_SERVE_LOGIN`이 모두 필요하다. 두 기기에서 같은 허용 계정으로 Tailscale을 켠다. 앱은 이 호스트의 HTTPS 주소에 직접 연결한다. 공용 중계, 포트 개방, 별도 로그인 페이지나 SSH 설정은 필요 없다.
- **컴퓨터의 로컬 Orbit → 설정 → 연결 및 기기 → 모바일 앱 → 연결 코드 만들기**를 선택한다. iPhone/iPad에서 QR을 스캔하면 주소를 먼저 확인한다. 카메라를 사용할 수 없으면 HTTPS 주소와 8자리 코드를 직접 입력한다. QR과 코드를 다른 사람에게 보내지 않는다. 한 번만 사용할 수 있으며 5분이 지나거나 여섯 번 틀리면 폐기된다. 다시 발급하면 이전 코드가 무효가 된다.
- 기기 한 대에는 호스트 하나를 연결한다. 호스트에는 최대 16대를 등록할 수 있으며 연결은 90일간 유지된다. 휴대폰에서 **설정 → 연결 해제**를 누르거나 컴퓨터에서 해당 기기 옆 **연결 해제**를 누른다. 오프라인에서 **이 기기에서만 삭제**했다면 컴퓨터에서도 반드시 해제한다. 이미 실행 중인 작업은 중지되지 않는다.
- 기기를 분실했다면 **컴퓨터에서 연결 해제** 후 Tailscale 기기와 계정 접근 권한도 회수한다. 앱 토큰을 취소해도 원래 허용된 원격 웹 접근은 별개다. Serve 주소를 변경했다면 이전 연결을 해제하고 다시 페어링한다. 호스트가 연결을 거부하면 노출 포트를 늘리는 대신 계정, HTTPS 주소, Serve가 전달하는 Host와 신원 헤더부터 확인한다.

## 손에 들고 쓰는 흐름

- **받은함**에서 승인·질문, 문제, 새 답변, 진행 중인 작업 순으로 본다. 알림이나 항목을 누르면 해당 실행으로 이동한다. 항목을 왼쪽으로 밀면 읽음 버튼이 나온다. 승인과 거절은 반드시 요청 내용을 연 뒤에 한다.
- **대화**에서 봇·역할·프로젝트·최근 요청을 검색한다. 왼쪽으로 밀어 고정하거나, 대화 안의 더보기 메뉴에서 고정한다. 위쪽 대화 제목을 누르면 현재 대화 위에 전환 목록이 열린다. 왼쪽 가장자리에서 밀면 목록으로 돌아간다.
- [대화형 답변](interactive-replies.md)에서 시안을 넘기거나 이미지를 확대하고 선택한 내용을 현재 대화의 초안에 추가한다. 이미지를 새로 첨부하는 기능과는 다르다.
- 텍스트를 보내고 답변을 읽거나 복사할 수 있다. 단체방에서는 수신 봇을 확인한다. 실행 중 하단 상태를 누르면 작업 목록과 도구 진행 내역을, 대기 건수를 누르면 순서를 본다. 실행 중단은 별도 확인이 필요하다. 호스트가 기존의 실행 정책, 방 구성과 승인 버전을 확인한다.
- 이미지·앱 제어·격리 실행·커넥터·위임·단체방 라운드처럼 휴대폰에서 근거를 모두 볼 수 없는 승인과 실행 중 질문 응답은 **호스트 전용**이다. 새 봇과 프로젝트 생성, 첨부, 작업 파일 검토, 터미널과 브라우저도 호스트에서 한다.
- 작성 중인 글과 읽던 위치는 같은 앱 세션의 대화별 메모리에 남는다. 앱을 종료하거나 연결을 지우면 복구되지 않는다. 고정 목록은 기기별이다. 백그라운드에서 화면을 가리고 조회를 멈춘다. 다시 활성화할 때 상태만 조회한다. 결과가 불확실한 요청은 자동 재전송하지 않는다. 기존 기록을 확인한 뒤 수정하지 않은 메시지를 다시 보내면 같은 요청 ID로 중복 실행을 막는다.

## 푸시 알림 선택 설정

알림 없이도 연결과 대화는 동작한다. 알림을 쓰려면 호스트가 Apple Push Notification service(APNs)에 접속할 수 있어야 한다. 별도의 Orbit 푸시 서버는 없다.

1. 본인이 관리하는 Apple Developer 계정에서 앱 ID에 푸시 권한을 설정하고 APNs 인증 키를 준비한다. **키 파일이나 토큰을 소스·앱 번들·로그에 넣지 않는다.**
2. 실제 호스트 데이터 폴더(기본 `~/.orbit`, 별도 실행은 `--data`)에 PKCS#8 형식의 `mobile-apns.p8`과 아래 형식의 `mobile-apns.json`을 둔다. 예시 값을 자신의 팀 ID, 키 ID, 실제 앱 Bundle Identifier로 바꾼다. 두 파일을 호스트 실행 사용자만 읽고 쓸 수 있게 설정한다(Unix에서 `chmod 600`, 심볼릭 링크·하드 링크 금지).

```json
{
  "teamId": "<Team ID>",
  "keyId": "<APNs Key ID>",
  "topic": "dev.a7garden.orbit.mobile",
  "environment": "development"
}
```

3. Debug 개발 서명은 `development`, 배포 서명은 `production`이다. 호스트 하나당 환경과 topic 하나만 사용한다. 프로필의 실제 `aps-environment`와 맞춰야 한다. 작업 중인 실행이 없을 때 [호스트를 재시작](host.md)하고 앱에서 **설정 → 푸시 알림 → 알림 받기**를 켠다. iOS 권한 요청에 동의한 다음 **테스트 알림 보내기**로 확인한다. Apple의 접수와 화면에 표시되는 것은 별개다. 알림 권한·집중 모드·네트워크·서명을 구분해 점검한다.
4. 승인·질문·오류와 사용 한도 대기를 알린다. 작업 완료 알림은 별도로 끌 수 있다. 알림 본문은 기기에서 번역된다. 호스트는 대화·파일·프로젝트 이름이나 도구 인자를 보내지 않는다. 기기, 대화와 실행의 식별자만 이동에 사용한다. 알림 자체로는 실행이나 승인을 할 수 없다. 호스트 시작 전 기록은 다시 발송하지 않는다.

## 구현과 검증

- [Swift 셸](../mobile/ios/App)은 번들 안의 [화면](../web/mobile)만 연다. WKWebView의 직접 통신은 CSP로 차단한다. 네트워크, QR, Keychain, 알림, 키보드와 가장자리 제스처는 네이티브가 처리한다. 외부 HTTPS 링크는 시스템 Safari 보기에서 따로 연다. [Vite 설정](../mobile/vite.config.mjs)은 호스트의 `dist`가 아닌 `.build/mobile/Web`에 리소스를 만든다.
- [API](../server/mobile.ts)는 기존 Origin·Tailnet 검사를 거친 뒤 로컬 관리 경로와 기기용 `/api/mobile/v1`을 분리한다. 발급 코드는 메모리에만, 임의 기기 토큰은 iOS의 잠금 해제 시에만 읽을 수 있는 이 기기 전용 Keychain에만 저장한다. 호스트의 `mobile-devices.json`에는 토큰 해시와 유효 기간, 주소, 기기 종류 및 선택한 APNs 등록 정보를 둔다. 이 파일도 비공개로 관리한다. JS에 인증 토큰을 넘기지 않는다.
- `npm run check`와 `node --test test/mobile.test.ts`로 호스트 검사를 실행한다. 사용 중이 아닌 전용 iOS Simulator를 부팅하고 `npm run test:ios -- <UDID>`를 실행하면 앱과 호스트를 빌드하고 임시 미리보기에서 XCTest와 XCUITest를 실행한다. 이 검사에서는 로컬 포트 48378이 비어 있어야 한다. 출력된 `.xcresult`에 시뮬레이터 화면이 담긴다. 직접 확인하려면 `npm run preview -- --port 48378`을 실행하고 로컬 창에서 코드를 만든 뒤 `http://127.0.0.1:48378`로 연결한다. 이 HTTP 예외는 **Debug 시뮬레이터에서만** 허용된다.
- 시뮬레이터 검사는 실기기에서 카메라 스캔, Tailscale Serve 인증과 APNs 전달을 확인하는 과정을 대신하지 않는다.

설계 참고: [Herdr Mobile](https://herdr.dev/mobile/)의 직접 연결과 우선순위 받은함, [T3 Code 모바일 내비게이션](https://github.com/pingdotgg/t3code/blob/db03ce0d/docs/internals/12_mobile-navigation.md)의 화면 전환·알림 복귀, Orca의 기기 확인과 행 스와이프를 비교했다. Orbit은 자체 호스트 정책과 전송 경로를 그대로 사용한다.
