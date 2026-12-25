import UIKit
import UserNotifications

@MainActor
final class PushRegistration {
  static let shared = PushRegistration()
  private var request: CheckedContinuation<String, Error>?
  private var timeout: Task<Void, Never>?

  func finish(_ result: Result<String, Error>) {
    timeout?.cancel()
    timeout = nil
    request?.resume(with: result)
    request = nil
  }
  func enable(_ connection: Connection, completed: Bool, ask: Bool) async throws {
    let center = UNUserNotificationCenter.current()
    if ask {
      guard try await center.requestAuthorization(options: [.alert, .sound]) else {
        throw HostError.permission
      }
    }
    let status = await center.notificationSettings().authorizationStatus
    guard status == .authorized || status == .provisional else { throw HostError.permission }
    guard request == nil else { throw HostError.busy }
    let token: String = try await withCheckedThrowingContinuation { continuation in
      request = continuation
      timeout = Task {
        do { try await Task.sleep(for: .seconds(18)) } catch { return }
        finish(.failure(HostError.provider))
      }
      UIApplication.shared.registerForRemoteNotifications()
    }
    guard try Vault.read()?.id == connection.id else { throw HostError.revoked }
    let registration: Object = [
      "token": token,
      "environment": Bundle.main.object(forInfoDictionaryKey: "OrbitPushEnvironment") as! String,
      "topic": Bundle.main.bundleIdentifier!, "completed": completed,
    ]
    _ = try await Host.call(connection, "push", ["registration": registration])
  }
  func clear() {
    finish(.failure(HostError.cancelled))
    UIApplication.shared.unregisterForRemoteNotifications()
    UNUserNotificationCenter.current().removeAllDeliveredNotifications()
    NoticeRoute.shared.pending = nil
  }
}
