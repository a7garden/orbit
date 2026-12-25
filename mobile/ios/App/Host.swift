import Foundation
import Security

enum HostError: String, Error {
  case address, input, invalid, revoked, route, host, changed, offline, busy, storage, provider,
    delivery, permission, camera, cancelled, unknown
}
typealias Object = [String: Any]

struct Connection: Codable {
  let address: String
  let machine: String
  let id: String
  let token: String
  let expires: Double

  var summary: Object { ["address": address, "machine": machine, "id": id, "expires": expires] }

  // No untrusted hostnames, user info, base paths or redirects. An HTTP
  // exception exists only in a debug simulator, for the local preview host.
  static func endpoint(_ input: String) throws -> String {
    let raw = input.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    let supplied = raw.contains("://") ? raw : "https://" + raw
    guard let parts = URLComponents(string: supplied),
      let host = parts.host, !host.isEmpty, parts.user == nil, parts.password == nil,
      parts.query == nil, parts.fragment == nil, ["", "/"].contains(parts.path),
      !supplied.contains("%"), !supplied.contains("\\"),
      (1...65535).contains(parts.port ?? 443)
    else { throw HostError.address }
    if parts.scheme == "https",
      host.range(of: #"^([a-z0-9-]+\.){2,}ts\.net$"#, options: .regularExpression) != nil
    {
      return "https://" + host + (parts.port.map { ":\($0)" } ?? "")
    }
    #if DEBUG && targetEnvironment(simulator)
      if parts.scheme == "http", host == "127.0.0.1", let port = parts.port {
        return "http://127.0.0.1:\(port)"
      }
    #endif
    throw HostError.address
  }
}

enum Vault {
  static var query: Object {
    [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: Bundle.main.bundleIdentifier! + ".host",
      kSecAttrAccount as String: "active",
    ]
  }
  static func read() throws -> Connection? {
    var attributes = query
    attributes[kSecReturnData as String] = true
    var item: CFTypeRef?
    let status = SecItemCopyMatching(attributes as CFDictionary, &item)
    if status == errSecItemNotFound { return nil }
    guard status == errSecSuccess, let data = item as? Data else { throw HostError.storage }
    let record = try JSONDecoder().decode(Connection.self, from: data)
    guard try Connection.endpoint(record.address) == record.address else { throw HostError.address }
    return record
  }
  static func save(_ connection: Connection) throws {
    var item = query
    item[kSecValueData as String] = try JSONEncoder().encode(connection)
    item[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
    guard SecItemAdd(item as CFDictionary, nil) == errSecSuccess else { throw HostError.storage }
  }
  static func clear() throws {
    let status = SecItemDelete(query as CFDictionary)
    guard status == errSecSuccess || status == errSecItemNotFound else { throw HostError.storage }
  }
}

private final class DirectOnly: NSObject, URLSessionTaskDelegate {
  func urlSession(
    _ session: URLSession, task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
    completionHandler: @escaping @Sendable (URLRequest?) -> Void
  ) { completionHandler(nil) }
}

enum Host {
  static let session: URLSession = {
    let config = URLSessionConfiguration.ephemeral
    config.httpShouldSetCookies = false
    config.urlCredentialStorage = nil
    config.urlCache = nil
    config.timeoutIntervalForRequest = 30
    config.timeoutIntervalForResource = 40
    return URLSession(configuration: config, delegate: DirectOnly(), delegateQueue: nil)
  }()
  static func request(_ address: String, _ method: String, _ data: Object, token: String? = nil)
    async throws -> Object
  {
    let endpoint = try Connection.endpoint(address)
    guard let url = URL(string: endpoint + "/api/mobile/v1/" + method) else {
      throw HostError.address
    }
    var request = URLRequest(url: url)
    request.httpMethod = "POST"
    request.httpBody = try JSONSerialization.data(withJSONObject: data)
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.setValue("1", forHTTPHeaderField: "X-Orbit-Client")
    if let token { request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization") }
    let (body, response) = try await session.data(for: request)
    guard let http = response as? HTTPURLResponse else { throw HostError.offline }
    let result = (try? JSONSerialization.jsonObject(with: body)) as? Object
    if http.statusCode == 401 {
      if result?["error"] as? String == "revoked" { throw HostError.revoked }
      if method == "pair" && result?["error"] as? String == "invalid" { throw HostError.invalid }
      throw HostError.route
    }
    if let code = result?["error"] as? String, let error = HostError(rawValue: code) { throw error }
    if http.statusCode == 403 { throw HostError.route }
    if http.statusCode == 409 { throw HostError.changed }
    guard http.statusCode == 200, let result else { throw HostError.unknown }
    return result
  }
  static func call(_ connection: Connection, _ method: String, _ body: Object = [:]) async throws
    -> Object
  {
    try await request(connection.address, method, body, token: connection.token)
  }
}
