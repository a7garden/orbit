import AppKit
import UserNotifications

enum Notices {
    static func request(_ data: Data) -> UNNotificationRequest? {
        let titles = ["approval": orbitText("승인 요청"), "failed": orbitText("작업 실패"), "done": orbitText("작업 완료"),
                      "uncertain": orbitText("확인이 필요한 작업"), "automation": orbitText("자동화 완료"),
                      "automationError": orbitText("자동화 실패"), "limit": orbitText("사용 한도 도달")]
        guard let item = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let kind = item["kind"] as? String, let title = titles[kind],
              let thread = UUID(uuidString: item["thread"] as? String ?? ""),
              let run = UUID(uuidString: item["run"] as? String ?? "") else { return nil }
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = "Orbit"
        if item["sound"] as? Bool == true { content.sound = .default }
        content.userInfo = ["thread": thread.uuidString.lowercased(), "run": run.uuidString.lowercased(), "approval": kind == "approval"]
        return UNNotificationRequest(identifier: run.uuidString + kind, content: content, trigger: nil)
    }

    @MainActor static func badge(_ count: Int, on tile: NSDockTile) {
        tile.badgeLabel = count > 0 ? String(count) : nil
    }
}
