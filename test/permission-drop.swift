import AppKit

// Read-only contract: inspect drag pasteboard data and placement, never open
// a TCC pane or drop into it. A release test may also render a local fixture.
@main
struct PermissionDropTest {
    @MainActor static func main() {
        _ = NSApplication.shared
        let standard = NSRect(x: 0, y: 0, width: 1440, height: 900)
        for (screen, target) in [
            (standard, NSRect(x: 130, y: 60, width: 740, height: 670)),
            (standard, NSRect(x: 600, y: 80, width: 740, height: 700)),
            (standard, NSRect(x: 290, y: 155, width: 840, height: 625)),
            (NSRect(x: -1280, y: 0, width: 1280, height: 860), NSRect(x: -1040, y: 0, width: 810, height: 690)),
            (standard, standard)
        ] {
            let box = PermissionDrop.placement(beside: target, on: screen)
            precondition(screen.contains(box))
            precondition(screen == target || !box.intersects(target))
        }
        let clipboard = NSPasteboard.general.changeCount
        for kind in DriverPermission.allCases {
            let pane = kind == .screen ? "ScreenCapture" : "Accessibility"
            precondition(kind.settingsURL.absoluteString == "x-apple.systempreferences:com.apple.preference.security?Privacy_" + pane)
            let tile = DriverTile(kind)
            precondition(tile.hitTest(NSPoint(x: 28, y: 38)) === tile)
            precondition(tile.hitTest(NSPoint(x: 180, y: 46)) === tile)
            let drag = tile.dragItem(at: NSPoint(x: 50, y: 32))
            let file = drag.item as! NSPasteboardItem
            precondition(file.types == [.fileURL])
            precondition(URL(string: file.string(forType: .fileURL)!)?.path == "/Applications/CuaDriver.app")
            precondition(drag.draggingFrame.midX == 50)
        }
        precondition(NSPasteboard.general.changeCount == clipboard)
        if CommandLine.arguments.contains("--installed") { precondition(DriverBundle.verified) }
        if let settings = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.systempreferences").first {
            print("Settings window geometry available:", PermissionDrop.settingsFrame(pid: settings.processIdentifier) != nil)
        }
        if let i = CommandLine.arguments.firstIndex(of: "--render") {
            let fixture = PermissionDrop(.screen) { fatalError("no drops in tests") }
            let box = NSRect(x: 0, y: 0, width: 740, height: 625)
            fixture.present(beside: box)
            defer { fixture.dismiss() }
            let panel = NSApp.windows.first { $0.title == "orbit · 화면 기록" } as! NSPanel
            precondition(panel.isVisible && !panel.isKeyWindow && panel.hidesOnDeactivate == false)
            let view = panel.contentView!
            view.layoutSubtreeIfNeeded()
            view.displayIfNeeded()
            let bitmap = view.bitmapImageRepForCachingDisplay(in: view.bounds)!
            view.cacheDisplay(in: view.bounds, to: bitmap)
            try! bitmap.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: CommandLine.arguments[i+1]))
        }
        print("OK: 2 permission links, bundled app file URL, isolated drag data, 5 window positions")
    }
}