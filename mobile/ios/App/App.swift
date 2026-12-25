import SafariServices
import UIKit
import UserNotifications
import WebKit

@main
final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    UNUserNotificationCenter.current().delegate = self
    return true
  }
  func application(
    _ application: UIApplication, configurationForConnecting session: UISceneSession,
    options: UIScene.ConnectionOptions
  ) -> UISceneConfiguration {
    let config = UISceneConfiguration(name: nil, sessionRole: session.role)
    config.delegateClass = SceneDelegate.self
    return config
  }
  func application(
    _ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
  ) {
    PushRegistration.shared.finish(
      .success(deviceToken.map { String(format: "%02x", $0) }.joined()))
  }
  func application(
    _ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error
  ) {
    PushRegistration.shared.finish(.failure(HostError.provider))
  }
  func userNotificationCenter(
    _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
    withCompletionHandler done: @escaping () -> Void
  ) {
    if response.actionIdentifier == UNNotificationDefaultActionIdentifier {
      NoticeRoute.shared.receive(response.notification.request.content.userInfo)
    }
    done()
  }
  func userNotificationCenter(
    _ center: UNUserNotificationCenter, willPresent notification: UNNotification,
    withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void
  ) {
    guard let current = try? Vault.read(),
      notification.request.content.userInfo["device"] as? String == current.id
    else { return done([]) }
    done([.banner, .list])
  }
}

@MainActor
final class NoticeRoute {
  static let shared = NoticeRoute()
  weak var screen: Shell?
  var pending: Object?
  // A notification selects only a thread + turn on the currently paired
  // host. Never open a supplied URL or accept a command from the payload.
  static func destination(_ info: [AnyHashable: Any], device: String) -> [String: String]? {
    guard info["device"] as? String == device,
      let thread = info["thread"] as? String, UUID(uuidString: thread) != nil,
      let run = info["run"] as? String, UUID(uuidString: run) != nil
    else { return nil }
    return ["thread": thread, "run": run, "device": device]
  }
  func receive(_ info: [AnyHashable: Any]) {
    guard let current = try? Vault.read(), let route = Self.destination(info, device: current.id)
    else { return }
    pending = route
    screen?.event("notice", [:])
  }
  func take() -> Object {
    defer { pending = nil }
    return pending ?? [:]
  }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?
  let screen = Shell()
  let cover = UIView()
  func scene(
    _ scene: UIScene, willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard let scene = scene as? UIWindowScene else { return }
    let window = UIWindow(windowScene: scene)
    window.rootViewController = screen
    self.window = window
    window.makeKeyAndVisible()
    if let response = connectionOptions.notificationResponse {
      NoticeRoute.shared.receive(response.notification.request.content.userInfo)
    }
  }
  func sceneWillResignActive(_ scene: UIScene) {
    guard let window else { return }
    cover.frame = window.bounds
    cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    cover.backgroundColor = .systemBackground
    window.addSubview(cover)
    screen.event("suspend", [:])
  }
  func sceneDidBecomeActive(_ scene: UIScene) {
    cover.removeFromSuperview()
    screen.event("resume", [:])
  }
}

final class Shell: UIViewController, WKNavigationDelegate, UIGestureRecognizerDelegate {
  private(set) var web: WKWebView!
  private let page = Bundle.main.url(
    forResource: "shell", withExtension: "html", subdirectory: "Web")!
  private lazy var bridge = Bridge(screen: self)
  var canPop = false
  override func viewDidLoad() {
    super.viewDidLoad()
    NoticeRoute.shared.screen = self
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    config.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "orbit")
    web = WKWebView(frame: .zero, configuration: config)
    web.navigationDelegate = self
    web.translatesAutoresizingMaskIntoConstraints = false
    web.scrollView.contentInsetAdjustmentBehavior = .never
    web.scrollView.isScrollEnabled = false
    registerForTraitChanges([UITraitPreferredContentSizeCategory.self]) {
      (screen: Shell, _: UITraitCollection) in
      screen.event("layout", screen.insets)
    }
    NotificationCenter.default.addObserver(
      self, selector: #selector(accessibilityChanged),
      name: UIAccessibility.reduceMotionStatusDidChangeNotification, object: nil)
    web.allowsLinkPreview = false
    view.backgroundColor = .systemBackground
    web.isOpaque = false
    view.addSubview(web)
    let keyboard = view.keyboardLayoutGuide
    keyboard.usesBottomSafeArea = false
    NSLayoutConstraint.activate([
      web.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
      web.topAnchor.constraint(equalTo: view.topAnchor),
      web.bottomAnchor.constraint(equalTo: keyboard.topAnchor),
    ])
    let back = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(edge(_:)))
    back.edges = .left
    back.delegate = self
    web.addGestureRecognizer(back)
    web.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
  }
  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    if web != nil { event("layout", insets) }
  }
  @objc private func accessibilityChanged() { event("layout", insets) }
  var insets: Object {
    let safe = view.safeAreaInsets
    return [
      "top": safe.top, "left": safe.left, "right": safe.right,
      "bottom": web.frame.maxY < view.bounds.height - 2 ? 6 : safe.bottom,
      "size": UIFont.preferredFont(forTextStyle: .body).pointSize,
      "reduce": UIAccessibility.isReduceMotionEnabled,
    ]
  }
  func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool { canPop }
  @objc private func edge(_ gesture: UIScreenEdgePanGestureRecognizer) {
    let dx = max(0, gesture.translation(in: web).x)
    let ended = gesture.state == .ended
    let done = ended || gesture.state == .cancelled || gesture.state == .failed
    let pop = ended && (dx > web.frame.width * 0.36 || gesture.velocity(in: web).x > 600)
    event("edge", ["x": dx, "done": done, "pop": pop])
  }
  func event(_ name: String, _ detail: Object) {
    web?.callAsyncJavaScript(
      "window.dispatchEvent(new CustomEvent('orbit:'+name,{detail:detail}))",
      arguments: ["name": name, "detail": detail], in: nil, in: .page, completionHandler: nil)
  }
  func webView(
    _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
    decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
  ) {
    guard let url = action.request.url else { return decisionHandler(.cancel) }
    if action.targetFrame?.isMainFrame == true && url == page { return decisionHandler(.allow) }
    if action.navigationType == .linkActivated && url.scheme == "https" && url.host != nil
      && url.user == nil && url.password == nil && presentedViewController == nil
    {
      present(SFSafariViewController(url: url), animated: true)
    }
    decisionHandler(.cancel)
  }
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    web.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
  }
  func trusted(_ message: WKScriptMessage) -> Bool {
    message.webView === web && message.frameInfo.isMainFrame && web.url == page
  }
}
