import XCTest

@testable import Orbit

final class OrbitTests: XCTestCase {
  func testEndpoint() throws {
    let host = "https://mac.tailnet.ts.net:8447"
    XCTAssertEqual(try Connection.endpoint(" MAC.tailnet.ts.net:8447/ "), host)
    XCTAssertEqual(try Connection.endpoint(host), host)
    for address in [
      "http://mac.tailnet.ts.net:8447", host + "/login", host + "?credential=x", host + "#fragment",
      "https://example.com", "https://user@mac.tailnet.ts.net",
      "https://mac.tailnet.ts.net.example.com", "https://mac.tailnet.ts.net:0",
      "https://mac.tailnet.ts.net:65536", "http://localhost:47821", "http://192.168.0.1:47821",
      "https://mac.tailnet.ts.net/%2e",
    ] {
      XCTAssertThrowsError(try Connection.endpoint(address))
    }
    #if DEBUG && targetEnvironment(simulator)
      XCTAssertEqual(try Connection.endpoint("http://127.0.0.1:48378"), "http://127.0.0.1:48378")
    #else
      XCTAssertThrowsError(try Connection.endpoint("http://127.0.0.1:48378"))
    #endif
  }
  @MainActor func testNotificationCannotChangeDeviceOrRequestAction() {
    let device = UUID().uuidString
    let thread = UUID().uuidString
    let run = UUID().uuidString
    var info = [
      "device": device, "thread": thread, "run": run, "command": "run.review",
      "url": "https://example.org/",
    ]
    XCTAssertNil(NoticeRoute.destination(info, device: UUID().uuidString))
    XCTAssertEqual(
      NoticeRoute.destination(info, device: device),
      ["device": device, "thread": thread, "run": run])
    info["thread"] = "file://untrusted"
    XCTAssertNil(NoticeRoute.destination(info, device: device))
    XCTAssertNil(NoticeRoute.destination(["device": device], device: device))
  }
  func testBridgeSummaryOmitsCredentials() {
    let link = Connection(
      address: "https://mac.tailnet.ts.net", machine: "Host", id: UUID().uuidString,
      token: "not-a-real-credential", expires: 1)
    XCTAssertEqual(Set(link.summary.keys), Set(["address", "machine", "id", "expires"]))
  }
}
