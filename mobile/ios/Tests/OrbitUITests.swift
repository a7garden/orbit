import XCTest
import UIKit

final class OrbitUITests: XCTestCase {
  let app = XCUIApplication()
  private let base = "http://127.0.0.1:48378"

  // Only the disposable --preview fixture on this exact simulator loopback port.
  private func request(_ path: String, _ body: [String: Any]? = nil) async throws -> [String: Any] {
    var r = URLRequest(url: URL(string: base + path)!)
    r.setValue("1", forHTTPHeaderField: "X-Orbit-Client")
    if let body {
      r.httpMethod = "POST"
      r.httpBody = try JSONSerialization.data(withJSONObject: body)
      r.setValue("application/json", forHTTPHeaderField: "Content-Type")
      r.setValue(base, forHTTPHeaderField: "Origin")
    }
    let (bytes, response) = try await URLSession.shared.data(for: r)
    guard let http = response as? HTTPURLResponse, http.statusCode == 200, http.url == r.url else {
      throw URLError(.badServerResponse)
    }
    return try XCTUnwrap(JSONSerialization.jsonObject(with: bytes) as? [String: Any])
  }
  @MainActor private func shot(_ name: String) {
    let capture = XCTAttachment(screenshot: app.screenshot())
    capture.name = name
    capture.lifetime = .keepAlways
    add(capture)
  }
  @MainActor private func button(_ label: String) -> XCUIElement {
    app.webViews.buttons.matching(
      NSPredicate(format: label == "대화" ? "label == %@" : "label CONTAINS %@", label)
    ).firstMatch
  }
  @MainActor private func press(_ label: String, file: StaticString = #filePath, line: UInt = #line)
  {
    let element = button(label)
    XCTAssertTrue(element.waitForExistence(timeout: 8), label, file: file, line: line)
    element.tap()
  }
  @MainActor func testPhoneFlow() async throws {
    #if !targetEnvironment(simulator)
      throw XCTSkip("The fixture is local to the iOS Simulator")
    #else
      continueAfterFailure = false
      let state = try await request("/api/state")
      guard state["mode"] as? String == "preview" else {
        throw URLError(.userAuthenticationRequired)
      }
      let sessions = try await request("/api/mobile/admin/list", [:])
      XCTAssertEqual(sessions["address"] as? String, base)
      XCTAssertEqual(
        (sessions["devices"] as? [Any])?.count, 0, "Use a fresh preview on this test port")
      let turns = try XCTUnwrap(state["runs"] as? [[String: Any]])
      XCTAssertEqual(turns.count, 1)
      XCTAssertEqual(turns.first?["phase"] as? String, "approval")
      app.launchArguments = ["-AppleLanguages", "(ko)", "-AppleLocale", "ko_KR"]
      app.launch()
      XCTAssertTrue(app.webViews.firstMatch.waitForExistence(timeout: 10))
      if button("다시 연결").waitForExistence(timeout: 2) { press("다시 연결") }
      XCTAssertTrue(button("주소와 코드 직접 입력").waitForExistence(timeout: 6))
      shot("01-pair")
      press("연결 없이 둘러보기")
      XCTAssertTrue(button("일정을 정리해 줘").waitForExistence(timeout: 6))
      shot("20-demo-inbox")
      press("업무 분석")
      let sort = app.webViews.descendants(matching: .any).matching(
        NSPredicate(format: "label == %@", "큰 값부터")
      ).firstMatch
      XCTAssertTrue(sort.waitForExistence(timeout: 5))
      sort.tap()
      XCTAssertTrue(app.webViews.descendants(matching: .any).matching(
        NSPredicate(format: "label == %@", "원래 순서")
      ).firstMatch.waitForExistence(timeout: 5))
      shot("24-demo-chart")
      press("뒤로")
      press("홈 화면 시안을 비교해 줘")
      XCTAssertTrue(button("입력창에 추가").waitForExistence(timeout: 5))
      shot("21-demo-gallery")
      press("입력창에 추가")
      let sampleEditor = app.webViews.textViews.firstMatch
      XCTAssertTrue((sampleEditor.value as? String)?.contains("홈 화면 시안") == true)
      press("보내기")
      XCTAssertTrue(app.webViews.staticTexts.matching(
        NSPredicate(format: "label CONTAINS %@", "체험용 답변입니다")
      ).firstMatch.waitForExistence(timeout: 5))
      press("뒤로")
      press("일정을 정리해 줘")
      press("승인 요청 검토")
      XCTAssertTrue(button("승인 후 실행").waitForExistence(timeout: 5))
      shot("22-demo-review")
      press("승인 후 실행")
      XCTAssertTrue(app.webViews.staticTexts.matching(
        NSPredicate(format: "label CONTAINS %@", "체험용 일정입니다")
      ).firstMatch.waitForExistence(timeout: 5))
      shot("23-demo-response")
      press("뒤로")
      press("설정")
      press("체험 끝내기")
      let untouched = try await request("/api/state")
      let afterSample = try XCTUnwrap(untouched["runs"] as? [[String: Any]])
      XCTAssertEqual(afterSample.count, turns.count)
      XCTAssertEqual(afterSample.first?["phase"] as? String, "approval")
      press("주소와 코드 직접 입력")
      let fields = app.webViews.textFields
      XCTAssertTrue(fields.firstMatch.waitForExistence(timeout: 5))
      fields.firstMatch.tap()
      fields.firstMatch.typeText(base)
      let invitation = try await request("/api/mobile/admin/invite", [:])
      let code = try XCTUnwrap(invitation["code"] as? String)
      let number = fields.element(boundBy: 1)
      number.tap()
      number.typeText(code)
      press("연결하기")
      XCTAssertTrue(button("일일 업무 보고").waitForExistence(timeout: 10))
      shot("02-inbox")
      app.terminate()
      app.launch()
      // The paired identity must survive a cold launch without re-entering the code.
      press("일일 업무 보고")
      press("승인 요청 검토")
      XCTAssertTrue(button("승인 후 실행").waitForExistence(timeout: 4))
      shot("03-review")
      press("승인 후 실행")
      XCTAssertTrue(button("읽음으로 표시").waitForExistence(timeout: 25))
      shot("04-answer")
      press("읽음으로 표시")
      press("대화 전환")
      XCTAssertTrue(button("게임 QA").waitForExistence(timeout: 5))
      shot("09-switch")
      press("닫기")
      press("뒤로")
      press("대화")
      XCTAssertTrue(button("게임 QA").waitForExistence(timeout: 5))
      shot("05-chats")
      button("게임 QA").swipeLeft()
      XCTAssertTrue(button("고정").waitForExistence(timeout: 4))
      shot("10-swipe")
      press("고정")
      press("게임 QA")
      let editor = app.webViews.textViews.firstMatch
      XCTAssertTrue(editor.waitForExistence(timeout: 5))
      editor.tap()
      editor.typeText("Review release notes")
      shot("06-keyboard")
      app.coordinate(withNormalizedOffset: CGVector(dx: 0.002, dy: 0.31)).press(
        forDuration: 0.05,
        thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.31)))
      press("게임 QA")
      XCTAssertTrue(editor.waitForExistence(timeout: 5))
      XCTAssertEqual(editor.value as? String, "Review release notes")
      press("보내기")
      // Unlike scheduled work, a normal successful send doesn't set unread.
      let send = button("보내기")
      XCTAssertTrue(send.waitForExistence(timeout: 25))
      let answer = app.webViews.staticTexts.matching(
        NSPredicate(format: "label CONTAINS %@", "테스트 모델이 요청을 받았습니다")
      ).firstMatch
      XCTAssertTrue(answer.waitForExistence(timeout: 25))
      let updated = try await request("/api/state")
      let runs = try XCTUnwrap(updated["runs"] as? [[String: Any]])
      let matching = runs.filter { $0["prompt"] as? String == "Review release notes" }
      XCTAssertEqual(
        matching.count, turns.filter { $0["prompt"] as? String == "Review release notes" }.count + 1
      )
      XCTAssertEqual(matching.last?["phase"] as? String, "done")
      shot("08-message")
      editor.tap()
      editor.typeText("Preview design options")
      press("보내기")
      XCTAssertTrue(button("입력창에 추가").waitForExistence(timeout: 25))
      if !button("전체 화면으로 보기").isHittable {
        app.webViews.firstMatch.swipeDown()
      }
      press("전체 화면으로 보기")
      shot("09-gallery-open")
      let weekly = app.webViews.descendants(matching: .any).matching(
        NSPredicate(format: "label == %@", "주간 요약")
      ).firstMatch
      // WebKit exposes aria-pressed as a toggle rather than a plain button.
      XCTAssertTrue(weekly.waitForExistence(timeout: 5))
      weekly.tap()
      shot("09-gallery")
      press("입력창에 추가")
      XCTAssertTrue(editor.waitForExistence(timeout: 5))
      XCTAssertTrue((editor.value as? String)?.contains("작업 홈 시안: 주간 요약") == true)
      let reviewed = try await request("/api/state")
      let reviewedRuns = try XCTUnwrap(reviewed["runs"] as? [[String: Any]])
      XCTAssertEqual(reviewedRuns.count, runs.count + 1)
      shot("10-selection")
      // The desktop host posts a screenshot of this isolated preview, not a device photo.
      // Only the completed reply may expose that attachment to the paired app.
      let conversation = try XCTUnwrap(matching.last?["thread"] as? String)
      let image = app.webViews.firstMatch.screenshot().image
      let scale = min(1, 1200 / max(image.size.width, image.size.height))
      let size = CGSize(width: image.size.width * scale, height: image.size.height * scale)
      let format = UIGraphicsImageRendererFormat()
      format.scale = 1
      let preview = UIGraphicsImageRenderer(size: size, format: format).pngData { _ in
        image.draw(in: CGRect(origin: .zero, size: size))
      }
      _ = try await request("/api/message-images", [
        "type": "message.send", "thread": conversation, "request": UUID().uuidString.lowercased(),
        "prompt": "Preview attached image [이미지 #1]",
        "images": [["slot": 1, "data": preview.base64EncodedString()]]
      ])
      XCTAssertTrue(button("이미지 확대").waitForExistence(timeout: 25))
      press("이미지 확대")
      press("확대")
      XCTAssertTrue(button("화면에 맞추기").isEnabled)
      shot("11-zoom")
      press("화면에 맞추기")
      press("닫기")
      XCTAssertTrue((editor.value as? String)?.contains("작업 홈 시안: 주간 요약") == true)
      press("뒤로")
      press("설정")
      XCTAssertTrue(button("연결 해제").waitForExistence(timeout: 5))
      shot("07-settings")
      press("연결 해제")
      XCTAssertTrue(button("닫기").waitForExistence(timeout: 5))
      let confirm = try XCTUnwrap(
        app.webViews.buttons.matching(NSPredicate(format: "label == '연결 해제'"))
          .allElementsBoundByIndex.last)
      confirm.tap()
      XCTAssertTrue(button("주소와 코드 직접 입력").waitForExistence(timeout: 6))
      let after = try await request("/api/mobile/admin/list", [:])
      XCTAssertEqual((after["devices"] as? [Any])?.count, 0)
    #endif
  }
}
