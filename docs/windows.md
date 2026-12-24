# Orbit Windows x64

[GitHub Releases](https://github.com/a7garden/orbit/releases/latest)에서 설치본과 `SHA256SUMS`를 받는다. `Get-FileHash .\Orbit-…-x64.exe`로 해시를 비교한다. 현재 설치본은 Authenticode 서명이 없다. 조직 정책이 차단하면 우회하지 않는다. WebView2나 전역 Node는 필요 없다. Windows 일반 사용자 세션에서 설치하고 기존 수동 호스트를 먼저 종료한다. 앱과 웹은 동일한 `%USERPROFILE%\.orbit`을 사용한다.

- 창을 닫으면 트레이에서 계속 실행한다. 트레이에서 로그인 자동 실행을 켜면 다음 로그인부터 창 없이 시작한다. 로그아웃 뒤에는 동작하지 않는다. 호스트가 종료되면 최대 세 번 재시작한다. 반복 실패 시 수동 호스트 및 47821 포트 충돌을 확인한다. 완전히 종료하려면 트레이 → Orbit 종료를 선택한다.
- [Cua Driver](https://cua.ai/docs/cua-driver)를 설치하고 새 터미널에서 `cua-driver.exe --version`을 확인한 뒤 앱을 다시 시작한다. 설정 → 권한 및 보안에서 설치 감지를 확인한다. 실제 앱 권한이나 조작 성공 여부는 버전만으로 판단할 수 없다. 채팅 **+ → 앱 조작 요청**에서 실행 중인 일반 권한 앱의 이름을 입력하거나 exe를 선택한다. 선택기는 파일명만 전달한다. 매 요청마다 대상과 내용을 검토하고 승인한다. 잠금 화면·관리자 앱·일부 백그라운드 입력은 지원하지 않는다.
- GitHub CLI를 설치하고 저장소 읽기 권한이 있는 계정으로 `gh auth login` 후 Orbit을 다시 연다. 시작 시와 6시간마다 최신 릴리스 태그를 확인한다. 설정 → 일반 또는 트레이 → 업데이트 확인으로 직접 확인할 수도 있다. 새 버전 알림을 클릭하면 릴리스가 열린다. 작업을 마치고 데이터를 백업한 뒤 트레이에서 종료하고 새 설치본을 실행한다. 무인 설치나 다운그레이드는 하지 않는다. 복구 시 같은 버전의 백업과 이전 설치본을 사용한다.

## 배포

Gitea `origin`은 Mac 배포용으로 유지한다. GitHub `github`은 비공개 `a7garden/orbit`이다. GitHub `main`에 `git checked-push github main`으로 전송하면 `.github/workflows/windows.yml`이 Windows에서 타입·선택 테스트, 웹 빌드, NSIS 패키징, 패키지 내 임시 호스트의 HTTP 응답과 정상 종료, 실제 Electron 창 렌더링·설치 버전·창을 닫은 뒤 호스트 유지를 검사한다. 통과하면 같은 러너의 마지막 단계가 별도 Actions 아티팩트 없이 `windows-v0.6.<run_number>` 설치본과 해시를 비공개 릴리스로 게시한다. 같은 버전을 덮어쓰지 않는다. 새 빌드는 Actions에서 새 실행을 시작한다. Gitea만 갱신하면 GitHub Actions는 실행되지 않는다.

호스트는 `windows/runtime`에 전용 Node와 운영 의존성을 포함한다. 다시 패키징할 때는 생성한 staging 디렉터리가 없는 깨끗한 체크아웃을 사용한다. 설치 후 별도 실기기 확인: 로그인 시작, 폴더 선택, 메모장 대상 첫 승인 및 거절, 터미널, 창 닫기와 트레이 복귀, 이전 버전의 업데이트 알림.
