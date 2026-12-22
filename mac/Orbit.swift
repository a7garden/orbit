import AppKit
import WebKit

@main
@MainActor
final class Orbit: NSObject, NSApplicationDelegate, WKNavigationDelegate {
    private var window: NSWindow!
    private var webView: WKWebView!
    private var address: URL!
    private var reconnect: NSStackView!

    static func main() {
        let app = NSApplication.shared
        let delegate = Orbit()
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        withExtendedLifetime(delegate) { app.run() }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let args = CommandLine.arguments
        var port = 47821
        if let i = args.firstIndex(of: "--port"), i + 1 < args.count,
           let value = Int(args[i + 1]), (1024...65535).contains(value) {
            port = value
        }
        address = URL(string: "http://127.0.0.1:\(port)/")!
        let menu = NSMenu()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "orbit 종료", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        menu.addItem(withTitle: appMenu.title, action: nil, keyEquivalent: "").submenu = appMenu
        let edit = NSMenu(title: "편집")
        for (title, method, key) in [("실행 취소", "undo:", "z"), ("잘라내기", "cut:", "x"),
                                      ("복사", "copy:", "c"), ("붙여넣기", "paste:", "v"), ("전체 선택", "selectAll:", "a")] {
            edit.addItem(withTitle: title, action: NSSelectorFromString(method), keyEquivalent: key)
        }
        menu.addItem(withTitle: edit.title, action: nil, keyEquivalent: "").submenu = edit
        let view = NSMenu(title: "보기")
        let reload = view.addItem(withTitle: "서버에 다시 연결", action: #selector(connect), keyEquivalent: "r")
        reload.target = self
        view.addItem(withTitle: "윈도우 닫기", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        menu.addItem(withTitle: view.title, action: nil, keyEquivalent: "").submenu = view
        NSApp.mainMenu = menu

        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        let size = NSRect(x: 0, y: 0, width: 1180, height: 780)
        window = NSWindow(contentRect: size, styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "orbit"
        window.minSize = NSSize(width: 580, height: 460)
        window.isReleasedWhenClosed = false
        window.center()
        window.setFrameAutosaveName("OrbitWorkspace")
        let root = NSView(frame: size)
        window.contentView = root
        webView.frame = root.bounds
        webView.autoresizingMask = [.width, .height]
        root.addSubview(webView)
        let title = NSTextField(labelWithString: "로컬 서버에 연결하지 못했습니다.")
        title.font = .systemFont(ofSize: 18, weight: .semibold)
        let message = NSTextField(labelWithString: "Mac에서 orbit 서버를 시작한 뒤 다시 연결하세요.  ·  \(port)")
        message.textColor = .secondaryLabelColor
        let button = NSButton(title: "다시 연결", target: self, action: #selector(connect))
        reconnect = NSStackView(views: [title, message, button])
        reconnect.orientation = .vertical
        reconnect.spacing = 14
        reconnect.translatesAutoresizingMaskIntoConstraints = false
        root.addSubview(reconnect)
        NSLayoutConstraint.activate([reconnect.centerXAnchor.constraint(equalTo: root.centerXAnchor),
                                     reconnect.centerYAnchor.constraint(equalTo: root.centerYAnchor)])
        window.makeKeyAndOrderFront(nil)
        connect()
    }

    @objc private func connect() {
        reconnect.isHidden = true
        webView.isHidden = false
        webView.load(URLRequest(url: address, cachePolicy: .reloadIgnoringLocalCacheData))
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag { window.makeKeyAndOrderFront(nil) }
        return true
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        let local = url?.scheme == address.scheme && url?.host == address.host && url?.port == address.port
        decisionHandler(local && action.targetFrame?.isMainFrame == true ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled {
            webView.isHidden = true
            reconnect.isHidden = false
        }
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { connect() }
}
