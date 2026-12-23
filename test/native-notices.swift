import AppKit
import UserNotifications

@main
struct TestNotices {
    @MainActor static func main() throws {
        let tile = NSApplication.shared.dockTile
        Notices.badge(7, on: tile)
        precondition(tile.badgeLabel == "7")
        Notices.badge(0, on: tile)
        precondition(tile.badgeLabel == nil || tile.badgeLabel == "")
        let thread = UUID(), run = UUID()
        func request(_ kind: String) throws -> UNNotificationRequest? {
            Notices.request(try JSONSerialization.data(withJSONObject: [
                "thread": thread.uuidString, "run": run.uuidString, "kind": kind,
                "sound": false, "body": "private text"
            ]))
        }
        let note = try request("approval")!
        precondition(note.content.userInfo["approval"] as? Bool == true)
        precondition(note.content.userInfo["thread"] as? String == thread.uuidString.lowercased())
        precondition(note.content.userInfo["run"] as? String == run.uuidString.lowercased())
        precondition(note.content.sound == nil && note.content.body == "Orbit")
        let other = try request("done")
        precondition(other != nil && other?.identifier != note.identifier)
        let invalid = try request("other")
        precondition(invalid == nil && Notices.request(Data()) == nil)
        print("Native Dock tile and private notification requests passed")
    }
}
