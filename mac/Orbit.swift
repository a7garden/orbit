import AppKit
import WebKit
import UserNotifications
import UniformTypeIdentifiers

// Keep native window buttons, full-screen and the system window manager. Only the
// free section of the title strip accepts a window drag, never a tab or editor.
@MainActor
private final class OrbitWindow: NSWindow {
    var grips: [CGRect] = []
    private var dragAnchor: NSPoint?
    override func sendEvent(_ event: NSEvent) {
        if event.type == .leftMouseDown || attachedSheet != nil || styleMask.contains(.fullScreen) {
            dragAnchor = nil
        }
        // AppKit normally takes over tracking. If it leaves drag events in our
        // queue, keep the pressed point under the cursor instead of forwarding to WebKit.
        if let anchor = dragAnchor {
            if event.type == .leftMouseUp { dragAnchor = nil; return }
            if event.type == .leftMouseDragged {
                let cursor = convertPoint(toScreen: event.locationInWindow)
                var next = frame
                next.origin = NSPoint(x: cursor.x - anchor.x, y: cursor.y - anchor.y)
                setFrameOrigin(constrainFrameRect(next, to: screen).origin)
                return
            }
        }
        if event.type == .leftMouseDown, attachedSheet == nil, !styleMask.contains(.fullScreen),
           let contentView, !grips.isEmpty {
            let local = contentView.convert(event.locationInWindow, from: nil)
            let point = CGPoint(x: local.x, y: contentView.isFlipped ? local.y : contentView.bounds.maxY - local.y)
            if point.x >= 76, point.y >= 3, grips.contains(where: { $0.contains(point) }) {
                if event.clickCount == 2 { performZoom(nil) }
                else {
                    dragAnchor = event.locationInWindow
                    performDrag(with: event)
                }
                return
            }
        }
        super.sendEvent(event)
    }
}

@main
@MainActor
final class Orbit: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandlerWithReply, UNUserNotificationCenterDelegate {
    private var window: OrbitWindow!
    private var webView: WKWebView!
    private var address: URL!
    private var reconnect: NSStackView!
    private var notice: NSTextField!
    private var setupButton: NSButton!
    private var installer: Process?
    private var permissionDrop: PermissionDrop?
    private let update = AppUpdate()
    private var reopening = false
    private var confirmClose = false

    static func main() {
        let app = NSApplication.shared
        if let action = CommandLine.arguments.dropFirst().first,
           ["--background-alert", "--notification-status"].contains(action) {
            app.setActivationPolicy(.prohibited)
            Task { @MainActor in
                let center = UNUserNotificationCenter.current()
                let permission = await center.notificationSettings().authorizationStatus
                if action == "--notification-status" {
                    print(permission == .authorized ? "authorized" : permission == .notDetermined ? "not-requested" : "unavailable")
                    exit(0)
                }
                guard permission == .authorized else { exit(2) }
                guard let data = try? FileHandle.standardInput.read(upToCount: 2048),
                      let request = Notices.request(data) else { exit(3) }
                do {
                    try await center.add(request)
                    exit(0)
                } catch { exit(4) }
            }
            app.run()
            return
        }
        let delegate = Orbit()
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        withExtendedLifetime(delegate) { app.run() }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let args = CommandLine.arguments
        UNUserNotificationCenter.current().delegate = self
        var port = 47821
        if let i = args.firstIndex(of: "--port"), i + 1 < args.count,
           let value = Int(args[i + 1]), (1024...65535).contains(value) {
            port = value
        }
        address = URL(string: "http://127.0.0.1:\(port)/")!
        if port == 47821, let i = args.firstIndex(of: "--resume-thread"), i + 1 < args.count,
           let id = UUID(uuidString: args[i + 1]) {
            address = URL(string: "#thread/" + id.uuidString.lowercased(), relativeTo: address)!.absoluteURL
        }
        installMenu()
        startInterface(port: port)
    }

    private func installMenu() {
        let menu = NSMenu()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: orbitText("설정…"), action: #selector(settings), keyEquivalent: ",").target = self
        appMenu.addItem(withTitle: orbitText("시작 안내"), action: #selector(setup), keyEquivalent: "").target = self
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: orbitText("orbit 종료"), action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        menu.addItem(withTitle: appMenu.title, action: nil, keyEquivalent: "").submenu = appMenu
        let edit = NSMenu(title: orbitText("편집"))
        for (title, method, key) in [(orbitText("실행 취소"), "undo:", "z"), (orbitText("잘라내기"), "cut:", "x"),
                                      (orbitText("복사"), "copy:", "c"), (orbitText("붙여넣기"), "paste:", "v"), (orbitText("전체 선택"), "selectAll:", "a")] {
            edit.addItem(withTitle: title, action: NSSelectorFromString(method), keyEquivalent: key)
        }
        menu.addItem(withTitle: edit.title, action: nil, keyEquivalent: "").submenu = edit
        let view = NSMenu(title: orbitText("보기"))
        let reload = view.addItem(withTitle: orbitText("서버에 다시 연결"), action: #selector(connect), keyEquivalent: "r")
        reload.target = self
        view.addItem(withTitle: orbitText("윈도우 닫기"), action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        menu.addItem(withTitle: view.title, action: nil, keyEquivalent: "").submenu = view
        NSApp.mainMenu = menu
    }

    private func startInterface(port: Int) {

        let config = WKWebViewConfiguration()
        // Keep appearance and setup progress across launches, but isolate preview ports.
        if port != 47821 { config.websiteDataStore = .nonPersistent() }
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "orbitMac")
        webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        let size = NSRect(x: 0, y: 0, width: 1180, height: 780)
        window = OrbitWindow(contentRect: size, styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                          backing: .buffered, defer: false)
        window.delegate = self
        window.title = "orbit"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.titlebarSeparatorStyle = .none
        window.minSize = NSSize(width: 580, height: 460)
        window.isReleasedWhenClosed = false
        window.center()
        window.setFrameAutosaveName("OrbitWorkspace")
        let root = NSView(frame: size)
        window.contentView = root
        webView.frame = root.bounds
        webView.autoresizingMask = [.width, .height]
        root.addSubview(webView)
        let icon = NSImageView(image: NSApp.applicationIconImage)
        icon.widthAnchor.constraint(equalToConstant: 72).isActive = true
        icon.heightAnchor.constraint(equalToConstant: 72).isActive = true
        let title = NSTextField(labelWithString: orbitText("이 Mac의 orbit 호스트에 연결할 수 없습니다"))
        title.font = .systemFont(ofSize: 19, weight: .semibold)
        let agent = FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/LaunchAgents/local.orbit.host.plist")
        let installed = FileManager.default.fileExists(atPath: agent.path)
        notice = NSTextField(wrappingLabelWithString: port != 47821
            ? orbitText("포트 {port}의 서버를 확인한 뒤 다시 연결하세요.").replacingOccurrences(of: "{port}", with: String(port))
            : installed ? orbitText("기존 설정과 대화를 유지한 채 호스트를 시작합니다.")
              : orbitText("봇과 대화를 관리할 호스트를 설치하고 로그인할 때 자동으로 시작합니다. 이 Mac에 Pi가 설치되어 있어야 합니다."))
        notice.widthAnchor.constraint(equalToConstant: 380).isActive = true
        notice.alignment = .center
        notice.textColor = .secondaryLabelColor
        setupButton = NSButton(title: installed ? orbitText("호스트 시작") : orbitText("설치하고 시작"), target: self, action: #selector(startHost))
        let button = NSButton(title: orbitText("다시 연결"), target: self, action: #selector(connect))
        let buttons = NSStackView(views: port == 47821 ? [button, setupButton] : [button])
        reconnect = NSStackView(views: [icon, title, notice, buttons])
        reconnect.orientation = .vertical
        reconnect.spacing = 14
        reconnect.translatesAutoresizingMaskIntoConstraints = false
        root.addSubview(reconnect)
        NSLayoutConstraint.activate([reconnect.centerXAnchor.constraint(equalTo: root.centerXAnchor),
                                     reconnect.centerYAnchor.constraint(equalTo: root.centerYAnchor)])
        window.makeKeyAndOrderFront(nil)
        connect()
    }

    @objc private func settings() { webView.evaluateJavaScript("location.hash='settings'") }
    @objc private func setup() { webView.evaluateJavaScript("location.hash='setup'") }

    func applicationDidBecomeActive(_ notification: Notification) {
        webView?.evaluateJavaScript("window.dispatchEvent(new Event('orbit-active'))")
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler reply: @escaping @MainActor (Any?, String?) -> Void) {
        let origin = message.frameInfo.securityOrigin
        guard message.webView === webView, message.frameInfo.isMainFrame, origin.protocol == "http",
              origin.host == "127.0.0.1", origin.port == address.port else { reply(nil, "Invalid origin"); return }
        if let data = message.body as? [String: Any], let rects = data["grips"] as? [[Double]],
           let width = data["viewport"] as? Double, width.isFinite, width > 0 {
            let scale = webView.bounds.width / CGFloat(width)
            window.grips = rects.prefix(64).compactMap { r in
                guard r.count == 4, r.allSatisfy({ $0.isFinite }), r[0] >= 0, r[1] >= 0,
                      r[2] <= width, r[3] <= 54, r[2] > r[0], r[3] > r[1] else { return nil }
                return CGRect(x: CGFloat(r[0]) * scale, y: CGFloat(r[1]) * scale,
                              width: CGFloat(r[2]-r[0]) * scale, height: CGFloat(r[3]-r[1]) * scale)
            }
            reply(true, nil)
            return
        }
        if let data = message.body as? [String: Any] {
            if let language = data["language"] as? String, OrbitLanguage.codes.contains(language) {
                if address.port == 47821 {
                    UserDefaults.standard.set(language, forKey: "orbit.language")
                }
                if OrbitLanguage.current != language {
                    OrbitLanguage.current = language
                    installMenu()
                }
                reply(true, nil)
                return
            }
            if let settings = data["backgroundAlerts"] as? String {
                guard address.port == 47821, update.installed, settings.utf8.count <= 131072 else { reply(false, nil); return }
                let file = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".orbit/mac-alerts.json")
                do {
                    if settings.isEmpty {
                        if FileManager.default.fileExists(atPath: file.path) { try FileManager.default.removeItem(at: file) }
                    } else {
                        try Data(settings.utf8).write(to: file, options: .atomic)
                        try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
                    }
                    reply(true, nil)
                } catch { reply(false, nil) }
                return
            }
            if let protect = data["confirmClose"] as? Bool {
                confirmClose = protect
                reply(true, nil)
                return
            }
            if let count = data["badge"] as? Int, count >= 0 {
                Notices.badge(count, on: NSApp.dockTile)
                reply(true, nil)
                return
            }
            if let note = data["notify"] as? [String: Any],
               let title = note["title"] as? String, let body = note["body"] as? String {
                let content = UNMutableNotificationContent()
                content.title = String(title.prefix(80))
                content.body = String(body.prefix(180))
                if note["sound"] as? Bool == true { content.sound = .default }
                if let thread = UUID(uuidString: note["thread"] as? String ?? ""),
                   let run = UUID(uuidString: note["run"] as? String ?? "") {
                    content.userInfo = ["thread": thread.uuidString.lowercased(),
                                        "run": run.uuidString.lowercased(),
                                        "approval": note["approval"] as? Bool == true]
                }
                Task { @MainActor in
                    let center = UNUserNotificationCenter.current()
                    let settings = await center.notificationSettings()
                    guard settings.authorizationStatus == .authorized else { reply(false, nil); return }
                    do {
                        try await center.add(UNNotificationRequest(identifier: UUID().uuidString,
                                                                   content: content, trigger: nil))
                        reply(true, nil)
                    } catch { reply(false, nil) }
                }
                return
            }
            if let text = data["exportConversation"] as? String, window.attachedSheet == nil,
               text.utf8.count <= 64 * 1024 * 1024 {
                let panel = NSSavePanel()
                panel.nameFieldStringValue = "orbit-conversation.json"
                panel.allowedContentTypes = [.json]
                panel.beginSheetModal(for: window) { result in
                    guard result == .OK, let url = panel.url else { reply(false, nil); return }
                    do {
                        try Data(text.utf8).write(to: url, options: .atomic)
                        reply(true, nil)
                    } catch { reply(nil, "Save failed") }
                }
                return
            }
        }
        guard let action = message.body as? String else { reply(nil, "Invalid request"); return }
        // No URLs, paths, or commands from JavaScript. Only the owner can pick a folder, an app or grant access.
        switch action {
        case "request-notifications":
            Task { @MainActor in
                let granted = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])
                reply(granted == true, nil)
            }
        case "revision":
            reply(update.installed && address.port == 47821 ? update.revision : nil, nil)
        case "apply-update":
            guard address.port == 47821, !reopening, window.attachedSheet == nil,
                  !window.isMiniaturized, window.isVisible else { reply(false, nil); return }
            reopening = true
            let prefix = "thread/"
            let fragment = webView.url?.fragment ?? ""
            let id = fragment.hasPrefix(prefix) ? fragment.dropFirst(prefix.count).split(separator: "/").first.map(String.init) : nil
            update.reopen(thread: id) { [weak self] opened in
                self?.reopening = false
                reply(opened, nil)
                if opened { NSApp.terminate(nil) }
            }
        case "folder", "pick-app":
            guard window.attachedSheet == nil else { reply(nil, "Busy"); return }
            let app = action == "pick-app"
            let picker = NSOpenPanel()
            picker.canChooseDirectories = !app
            picker.canChooseFiles = app
            picker.canCreateDirectories = false
            picker.allowsMultipleSelection = false
            picker.prompt = app ? orbitText("앱 선택") : orbitText("폴더 선택")
            picker.message = app ? orbitText("이번 메시지에서 조작할 앱을 선택하세요.") : orbitText("프로젝트에 연결할 작업 폴더를 선택하세요.")
            if app {
                picker.allowedContentTypes = [.applicationBundle]
                picker.directoryURL = URL(fileURLWithPath: "/Applications", isDirectory: true)
            }
            picker.beginSheetModal(for: window) { result in
                guard result == .OK, let url = picker.url else { reply(nil, nil); return }
                // An app selection names the target in the approval request; it never launches the app.
                reply(app ? url.deletingPathExtension().lastPathComponent : url.path, nil)
            }
        case "accessibility", "screen":
            permissionDrop?.dismiss()
            guard let permission = DriverPermission(rawValue: action),
                  NSWorkspace.shared.open(permission.settingsURL) else { reply(false, nil); return }
            if DriverBundle.verified {
                let helper = PermissionDrop(permission) { [weak self] in
                    self?.webView.evaluateJavaScript("window.dispatchEvent(new Event('orbit-active'))")
                }
                permissionDrop = helper
                helper.followSettings()
            }
            reply(true, nil)
        case "driver":
            let url = DriverBundle.url
            guard DriverBundle.verified else { reply(false, nil); return }
            NSWorkspace.shared.activateFileViewerSelecting([url])
            reply(true, nil)
        default: reply(nil, "Unknown action")
        }
    }
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor ([URL]?) -> Void) {
        let origin = frame.securityOrigin
        guard webView === self.webView, frame.isMainFrame, origin.protocol == "http",
              origin.host == "127.0.0.1", origin.port == address.port, window.attachedSheet == nil
        else { completionHandler(nil); return }
        let panel = NSOpenPanel()
        // WebKit doesn't pass the accept list. The composer allows multiple text files;
        // avatar pickers take exactly one image. Both validate the chosen data in the web UI.
        let text = parameters.allowsMultipleSelection
        panel.allowedContentTypes = text ? [.text, .json, .xml, .yaml] : [.png, .jpeg, .webP]
        panel.allowsMultipleSelection = text
        panel.canChooseDirectories = false
        panel.prompt = text ? orbitText("텍스트 파일 선택") : orbitText("이미지 선택")
        panel.beginSheetModal(for: window) { result in completionHandler(result == .OK ? panel.urls : nil) }
    }

    // This runs only from the native recovery view, never through a web message.
    @objc private func startHost() {
        guard address.port == 47821, installer == nil,
              let script = Bundle.main.url(forResource: "bootstrap", withExtension: "sh") else { return }
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/bin/bash")
        process.arguments = [script.path]
        process.environment = ["HOME": FileManager.default.homeDirectoryForCurrentUser.path,
                               "PATH": "/usr/bin:/bin:/usr/sbin:/sbin"]
        process.standardOutput = FileHandle.nullDevice
        process.standardError = FileHandle.nullDevice
        setupButton.isEnabled = false
        notice.stringValue = orbitText("호스트를 준비하고 있습니다…")
        installer = process
        process.terminationHandler = { [weak self] child in
            let status = child.terminationStatus
            DispatchQueue.main.async { self?.installed(status) }
        }
        do { try process.run() } catch { installed(-1) }
    }
    private func installed(_ status: Int32) {
        installer = nil
        setupButton.isEnabled = true
        switch status {
        case 0:
            setupButton.title = orbitText("호스트 시작")
            notice.stringValue = orbitText("호스트가 시작되면 다시 연결하세요.")
            connect()
        case 11: notice.stringValue = orbitText("기존 데이터가 있어 새로 설치하지 않았습니다. 호스트의 LaunchAgent 설정을 확인하세요.")
        default: notice.stringValue = orbitText("호스트를 시작하지 못했습니다. 시스템 설정의 로그인 항목과 ~/.orbit/logs를 확인하세요.")
        }
    }
    @objc private func connect() {
        permissionDrop?.dismiss()
        reconnect.isHidden = true
        webView.isHidden = false
        window.grips = []
        webView.load(URLRequest(url: address, cachePolicy: .reloadIgnoringLocalCacheData))
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        guard confirmClose && !reopening else { return true }
        let alert = NSAlert()
        alert.messageText = orbitText("작업 중인 Orbit 창을 닫을까요?")
        alert.informativeText = orbitText("호스트에서 실행 중인 업무는 계속됩니다.")
        alert.addButton(withTitle: orbitText("취소"))
        alert.addButton(withTitle: orbitText("닫기"))
        return alert.runModal() == .alertSecondButtonReturn
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard let window, window.isVisible else { return .terminateNow }
        return windowShouldClose(window) ? .terminateNow : .terminateCancel
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag { window.makeKeyAndOrderFront(nil) }
        return true
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler completion: @escaping (UNNotificationPresentationOptions) -> Void) {
        completion([.banner, .sound])
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                withCompletionHandler completion: @escaping () -> Void) {
        let info = response.notification.request.content.userInfo
        let thread = UUID(uuidString: info["thread"] as? String ?? "")?.uuidString.lowercased()
        let run = UUID(uuidString: info["run"] as? String ?? "")?.uuidString.lowercased()
        let approval = info["approval"] as? Bool == true
        DispatchQueue.main.async { [weak self] in
            defer { completion() }
            guard let self else { return }
            self.window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
            if let thread, let run {
                if self.webView.isLoading || self.webView.url == nil {
                    let path = approval ? "#inbox" : "#thread/\(thread)/\(run)"
                    if let url = URL(string: path, relativeTo: self.address) {
                        self.webView.load(URLRequest(url: url.absoluteURL))
                    }
                    return
                }
                let js = approval
                    ? "window.dispatchEvent(new CustomEvent('orbit-approval',{detail:'\(run)'}))"
                    : "location.hash='thread/\(thread)/\(run)'"
                self.webView.evaluateJavaScript(js)
            } else { self.webView.evaluateJavaScript("location.hash='inbox'") }
        }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard frame.isMainFrame, window.attachedSheet == nil else { completionHandler(false); return }
        let alert = NSAlert()
        alert.messageText = String(message.prefix(500))
        alert.addButton(withTitle: orbitText("확인"))
        alert.addButton(withTitle: orbitText("취소"))
        alert.beginSheetModal(for: window) { result in completionHandler(result == .alertFirstButtonReturn) }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        let local = url?.scheme == address.scheme && url?.host == address.host && url?.port == address.port
        if !local, action.navigationType == .linkActivated, action.sourceFrame.isMainFrame,
           let url, ["https","http"].contains(url.scheme ?? ""), url.host != nil,
           url.user == nil, url.password == nil {
            NSWorkspace.shared.open(url)
        }
        decisionHandler(local && action.targetFrame?.isMainFrame == true ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled {
            window.grips = []
            webView.isHidden = true
            reconnect.isHidden = false
        }
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { connect() }
}
