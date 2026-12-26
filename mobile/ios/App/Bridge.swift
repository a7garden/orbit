import UIKit
import WebKit

// The local bundle gets typed operations, not arbitrary HTTP, a JavaScript
// evaluator, credentials, or access to desktop-only host methods.
@MainActor
final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
  weak var screen: Shell?
  private var pairing = false
  private var watch: Task<Object, Error>?
  init(screen: Shell) { self.screen = screen }

  func userContentController(
    _ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
    replyHandler: @escaping (Any?, String?) -> Void
  ) {
    guard let screen, screen.trusted(message), let input = message.body as? Object,
      let method = input["method"] as? String, let body = input["body"] as? Object
    else {
      return replyHandler(nil, "input")
    }
    Task {
      do {
        let value = try await handle(method, body, input["device"] as? String, screen)
        replyHandler(value, nil)
      } catch {
        let failure = (error as? HostError) ?? (error is URLError ? .offline : .unknown)
        replyHandler(["failure": failure.rawValue], nil)
      }
    }
  }
  func handle(_ method: String, _ body: Object, _ device: String?, _ screen: Shell) async throws
    -> Object
  {
    switch method {
    case "boot":
      var status: Object = ["layout": screen.insets]
      if let connection = try Vault.read() { status["connection"] = connection.summary }
      return status
    case "route":
      screen.canPop = body["canPop"] as? Bool == true
      return [:]
    case "notice": return NoticeRoute.shared.take()
    case "scan": return try await Scanner.scan(from: screen)
    case "pair":
      guard !pairing, try Vault.read() == nil else { throw HostError.busy }
      guard let input = body["address"] as? String, let code = body["code"] as? String,
        code.range(of: "^[0-9]{8}$", options: .regularExpression) != nil
      else { throw HostError.input }
      let address = try Connection.endpoint(input)
      pairing = true
      defer { pairing = false }
      let data = try await Host.request(
        address, "pair",
        ["code": code, "name": UIDevice.current.userInterfaceIdiom == .pad ? "iPad" : "iPhone"])
      guard let id = data["id"] as? String, UUID(uuidString: id) != nil,
        let machine = data["machine"] as? String, let token = data["token"] as? String,
        let expires = data["expires"] as? Double
      else { throw HostError.invalid }
      let connection = Connection(
        address: address, machine: machine, id: id, token: token, expires: expires)
      do { try Vault.save(connection) } catch {
        _ = try? await Host.call(connection, "disconnect")
        throw HostError.storage
      }
      return connection.summary
    case "feedback":
      UIImpactFeedbackGenerator(style: .light).impactOccurred()
      return [:]
    default: break
    }
    guard let connection = try Vault.read(), device == connection.id else {
      throw HostError.revoked
    }
    switch method {
    case "pins":
      let key = "pins." + connection.id
      if let ids = body["ids"] as? [String], ids.count <= 1000,
        ids.allSatisfy({ UUID(uuidString: $0) != nil })
      {
        UserDefaults.standard.set(ids, forKey: key)
      }
      return ["ids": UserDefaults.standard.stringArray(forKey: key) ?? []]
    case "watch":
      watch?.cancel()
      let task = Task { try await Host.call(connection, "watch", body) }
      watch = task
      return try await task.value
    case "pause":
      watch?.cancel()
      return [:]
    case "state", "action", "test", "visual":
      return try await Host.call(connection, method, body)
    case "push":
      if body["enabled"] as? Bool == true {
        try await PushRegistration.shared.enable(
          connection, completed: body["completed"] as? Bool == true,
          ask: body["ask"] as? Bool == true)
      } else {
        _ = try await Host.call(connection, "push", ["registration": NSNull()])
        PushRegistration.shared.clear()
      }
      return [:]
    case "forget", "disconnect":
      if method == "disconnect" {
        do { _ = try await Host.call(connection, "disconnect") } catch HostError.revoked {}
      }
      guard try Vault.read()?.id == connection.id else { throw HostError.revoked }
      watch?.cancel()
      try Vault.clear()
      UserDefaults.standard.removeObject(forKey: "pins." + connection.id)
      PushRegistration.shared.clear()
      return [:]
    default: throw HostError.input
    }
  }
}
