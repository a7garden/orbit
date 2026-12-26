# Orbit for iPhone and iPad · Support

[Privacy Policy](mobile-privacy.md) · [한국어 지원](#한국어-지원)

Orbit for iPhone and iPad is a companion to the [open-source Orbit project](https://github.com/a7garden/orbit). To work with your own conversations, [install Orbit on your computer](https://github.com/a7garden/orbit/releases/latest) and keep it running. Only the demo works without a host.

**Try the app:** On the first screen, choose **Try without connecting**. Explore sample replies, approve a sample request, switch designs and add a choice to a draft. Use **Settings → Exit demo** to return. This mode requires no account, network or camera.

**Connect to your computer:** Use iOS or iPadOS 17 or later, a running [Orbit host](https://github.com/a7garden/orbit) with mobile support, and Tailscale on both devices. On the computer, configure Tailscale Serve for the host and open Settings → Connections & devices. Create a pairing code, then scan it or enter the HTTPS address and eight digits in the app. Confirm that the address belongs to the computer you intend to use.

**Troubleshooting**

- Codes expire in five minutes and work once. Create a new code if needed.
- If the host is unavailable, check that the computer is awake, Orbit is running, and your Tailscale policy permits access to its HTTPS address. Do not expose the host directly to the internet.
- Notifications require an Apple push provider configured on your host and permission on your device. Without notifications, you can still open the inbox.
- To remove a lost device, revoke it on the host. For sensitive requests the app may ask you to review details on the computer.

[Ask for help](https://github.com/a7garden/orbit/issues/new). Include your OS version and steps to reproduce. This is a public forum: do not post personal data, private conversations, host addresses, pairing codes, QR codes or tokens.

## 한국어 지원

iPhone·iPad용 Orbit은 [오픈소스 프로젝트 Orbit](https://github.com/a7garden/orbit)의 동반 앱입니다. 실제 대화를 이어가려면 [컴퓨터에 Orbit을 설치](https://github.com/a7garden/orbit/releases/latest)하고 실행해 두세요. 컴퓨터에 연결하지 않으면 체험 모드만 사용할 수 있습니다.

- **체험:** 첫 화면에서 **연결 없이 둘러보기**를 누르세요. 예시 요청을 승인하고 시안을 비교하거나 초안에 추가할 수 있습니다. 설정 → 체험 끝내기로 돌아옵니다. 계정·네트워크·카메라가 필요하지 않습니다.
- **연결:** iOS·iPadOS 17 이상과 모바일 기능을 지원하는 Orbit 호스트가 필요합니다. 양쪽에서 Tailscale을 켜고 컴퓨터에서 Tailscale Serve를 설정하세요. 컴퓨터의 설정 → 연결 및 기기에서 QR 코드를 만들고 앱에서 스캔하거나 HTTPS 주소와 8자리 코드를 입력하세요. 연결할 컴퓨터의 주소가 맞는지 확인하세요.
- **문제 해결:** 연결 코드는 5분 동안 한 번만 쓸 수 있습니다. 연결이 안 되면 컴퓨터의 잠자기, Orbit 실행 상태와 Tailscale 접근 권한을 확인하세요. 호스트를 인터넷에 직접 공개하지 마세요.
- **알림 및 보안:** 푸시는 호스트의 Apple 알림 설정과 기기 권한이 필요합니다. 알림 없이도 받은함을 열 수 있습니다. 기기 분실 시 컴퓨터에서 연결을 회수하세요. 민감한 요청은 컴퓨터에서 세부 정보를 확인해야 할 수 있습니다.

[연결과 알림 설정](mobile.md) · [문의하기](https://github.com/a7garden/orbit/issues/new). 공개 게시판에는 운영체제 버전과 재현 방법만 적고 개인정보, 대화, 호스트 주소, 연결 코드, QR 코드나 토큰은 올리지 마세요.
