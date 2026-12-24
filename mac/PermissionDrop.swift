import AppKit
import Security

enum DriverPermission: String, CaseIterable {
    case accessibility, screen

    var name: String { self == .screen ? orbitText("화면 기록") : orbitText("손쉬운 사용") }
    var settingsURL: URL {
        let pane = self == .screen ? "ScreenCapture" : "Accessibility"
        return URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_" + pane)!
    }
}

// The OS must receive Cua Driver's app bundle, not orbit, the CLI symlink or a web URL.
enum DriverBundle {
    static let url = URL(fileURLWithPath: "/Applications/CuaDriver.app", isDirectory: true)

    static var verified: Bool {
        guard url.resolvingSymlinksInPath().path == url.path else { return false }
        let rule = #"anchor apple generic and identifier "com.trycua.driver" and certificate leaf[subject.OU] = "YCK386LBJ7""#
        var requirement: SecRequirement?
        var code: SecStaticCode?
        guard SecRequirementCreateWithString(rule as CFString, [], &requirement) == errSecSuccess,
              let requirement,
              SecStaticCodeCreateWithPath(url as CFURL, [], &code) == errSecSuccess, let code else { return false }
        return SecStaticCodeCheckValidity(code, [], requirement) == errSecSuccess
    }
}

@MainActor
final class DriverTile: NSView, NSDraggingSource {
    private let icon = NSWorkspace.shared.icon(forFile: DriverBundle.url.path)
    var didDrop: (() -> Void)?
    private var start: NSPoint?

    init(_ permission: DriverPermission) {
        super.init(frame: NSRect(x: 7, y: 7, width: 278, height: 76))
        let image = NSImageView(frame: NSRect(x: 7, y: 12, width: 52, height: 52))
        image.image = icon
        image.imageScaling = .scaleProportionallyUpOrDown
        addSubview(image)
        let name = NSTextField(labelWithString: "Cua Driver")
        name.font = .systemFont(ofSize: 14, weight: .semibold)
        name.frame = NSRect(x: 69, y: 47, width: 200, height: 19)
        addSubview(name)
        let hint = NSTextField(wrappingLabelWithString:
            orbitText("{permission} 목록으로 드래그하세요. 이미 있다면 스위치만 켜세요.").replacingOccurrences(of: "{permission}", with: permission.name))
        hint.font = .systemFont(ofSize: 12)
        hint.textColor = .labelColor.withAlphaComponent(0.82)
        hint.frame = NSRect(x: 69, y: 8, width: 207, height: 35)
        addSubview(hint)
        setAccessibilityElement(true)
        setAccessibilityRole(.image)
        setAccessibilityLabel("Cua Driver. \(hint.stringValue)")
        toolTip = DriverBundle.url.path
    }
    required init?(coder: NSCoder) { nil }

    // Text and the icon form one drag target. Never put a file on the general clipboard.
    override func hitTest(_ point: NSPoint) -> NSView? { frame.contains(point) ? self : nil }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override var mouseDownCanMoveWindow: Bool { false }
    override func resetCursorRects() { addCursorRect(bounds, cursor: .openHand) }
    override func mouseDown(with event: NSEvent) { start = event.locationInWindow }
    override func mouseUp(with event: NSEvent) { start = nil }

    func dragItem(at point: NSPoint) -> NSDraggingItem {
        let file = NSPasteboardItem()
        file.setString(DriverBundle.url.absoluteString, forType: .fileURL)
        let item = NSDraggingItem(pasteboardWriter: file)
        item.setDraggingFrame(NSRect(x: point.x - 24, y: point.y - 24, width: 48, height: 48), contents: icon)
        return item
    }

    override func mouseDragged(with event: NSEvent) {
        let point = event.locationInWindow
        guard let start, hypot(point.x - start.x, point.y - start.y) >= 3 else { return }
        self.start = nil
        guard DriverBundle.verified else { window?.close(); return }
        let item = dragItem(at: convert(point, from: nil))
        beginDraggingSession(with: [item], event: event, source: self)
    }

    func draggingSession(_ session: NSDraggingSession, sourceOperationMaskFor context: NSDraggingContext) -> NSDragOperation {
        context == .outsideApplication ? .copy : []
    }
    func ignoreModifierKeys(for session: NSDraggingSession) -> Bool { true }
    func draggingSession(_ session: NSDraggingSession, endedAt point: NSPoint, operation: NSDragOperation) {
        // A successful drop is not a permission grant. Only the driver can confirm that.
        if !operation.isEmpty { didDrop?() }
    }
}

@MainActor
final class PermissionDrop: NSObject {
    static let size = NSSize(width: 316, height: 90)
    private let panel: NSPanel
    private var timer: Timer?
    private var hasAppeared = false
    private let opened = ProcessInfo.processInfo.systemUptime

    init(_ permission: DriverPermission, onDrop: @escaping () -> Void) {
        panel = NSPanel(contentRect: NSRect(origin: .zero, size: Self.size),
                        styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        super.init()
        panel.title = "orbit · \(permission.name)"
        panel.isReleasedWhenClosed = false
        panel.backgroundColor = .clear
        panel.isOpaque = false
        panel.hasShadow = true
        panel.hidesOnDeactivate = false
        panel.level = .floating
        panel.collectionBehavior = [.moveToActiveSpace, .fullScreenAuxiliary, .ignoresCycle]
        let background = NSVisualEffectView(frame: NSRect(origin: .zero, size: Self.size))
        background.material = .popover
        background.state = .active
        background.wantsLayer = true
        background.layer?.cornerRadius = 16
        background.layer?.masksToBounds = true
        let tile = DriverTile(permission)
        tile.didDrop = { [weak self] in
            self?.dismiss()
            onDrop()
        }
        background.addSubview(tile)
        let close = NSButton(image: NSImage(systemSymbolName: "xmark.circle.fill", accessibilityDescription: orbitText("안내 닫기"))!,
                             target: self, action: #selector(dismiss))
        close.isBordered = false
        close.contentTintColor = .secondaryLabelColor
        close.frame = NSRect(x: 283, y: 57, width: 26, height: 26)
        close.toolTip = orbitText("안내 닫기")
        background.addSubview(close)
        panel.contentView = background
    }

    // Only track the visible System Settings window while helping with this one action.
    // Window bounds are public metadata; orbit does not request AX or capture the screen.
    static func settingsFrame(pid: pid_t) -> NSRect? {
        guard let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements],
                                                       kCGNullWindowID) as? [[String: Any]],
              let top = NSScreen.screens.first?.frame.maxY else { return nil }
        return windows.compactMap { window -> NSRect? in
            guard window[kCGWindowOwnerPID as String] as? pid_t == pid,
                  window[kCGWindowLayer as String] as? Int == 0,
                  let bounds = window[kCGWindowBounds as String] as? NSDictionary,
                  let rect = CGRect(dictionaryRepresentation: bounds), rect.width >= 480, rect.height >= 320
            else { return nil }
            return NSRect(x: rect.minX, y: top - rect.maxY, width: rect.width, height: rect.height)
        }.max { $0.width * $0.height < $1.width * $1.height }
    }

    static func placement(beside target: NSRect, on screen: NSRect) -> NSRect {
        let room = screen.insetBy(dx: 8, dy: 8)
        let gap: CGFloat = 12
        let x = min(max(target.midX - size.width / 2, room.minX), room.maxX - size.width)
        let y = min(max(target.midY - size.height / 2, room.minY), room.maxY - size.height)
        let positions = [
            NSPoint(x: target.maxX + gap, y: y),
            NSPoint(x: target.minX - size.width - gap, y: y),
            NSPoint(x: x, y: target.minY - size.height - gap),
            NSPoint(x: x, y: target.maxY + gap)
        ]
        // On a maximized window stay over the lower sidebar, away from the permission switches.
        let fallback = NSPoint(x: max(room.minX, min(target.minX + gap, room.maxX - size.width)),
                               y: max(room.minY, min(target.minY + gap, room.maxY - size.height)))
        let origin = positions.first { room.contains(NSRect(origin: $0, size: size)) } ?? fallback
        return NSRect(origin: origin, size: size)
    }

    func present(beside target: NSRect) {
        guard let display = NSScreen.screens.max(by: {
            let a = $0.frame.intersection(target), b = $1.frame.intersection(target)
            return a.width * a.height < b.width * b.height
        }) else { return }
        let frame = Self.placement(beside: target, on: display.visibleFrame)
        if panel.frame != frame { panel.setFrame(frame, display: true) }
        if !panel.isVisible { panel.orderFrontRegardless() }
        hasAppeared = true
    }

    func followSettings() {
        let follow = Timer(timeInterval: 0.35, repeats: true) { [weak self] timer in
            MainActor.assumeIsolated {
                guard let self else { timer.invalidate(); return }
                self.update()
            }
        }
        timer = follow
        RunLoop.main.add(follow, forMode: .common)
        update()
    }

    private func update() {
        let age = ProcessInfo.processInfo.systemUptime - opened
        guard age < 150, (!hasAppeared || panel.isVisible) else { dismiss(); return }
        guard let app = NSWorkspace.shared.frontmostApplication,
              app.bundleIdentifier == "com.apple.systempreferences",
              let target = Self.settingsFrame(pid: app.processIdentifier) else {
            if hasAppeared || age > 10 { dismiss() }
            return
        }
        present(beside: target)
    }

    @objc func dismiss() {
        timer?.invalidate()
        timer = nil
        panel.orderOut(nil)
    }
}
