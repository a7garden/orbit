import AppKit

// The updater installs locally built files. Web content cannot supply a URL,
// executable, arguments, or release to install.
struct AppUpdate {
    static let installation = URL(fileURLWithPath: "/Applications/orbit.app", isDirectory: true)
    let revision: String?
    private let bundle: URL
    private let home: URL

    private static func read(_ file: URL) -> String? {
        guard let bytes = try? Data(contentsOf: file),
              let doc = try? JSONSerialization.jsonObject(with: bytes) as? [String: Any],
              let id = doc["revision"] as? String,
              id.utf8.count == 40, id.allSatisfy({ $0.isHexDigit }) else { return nil }
        return id
    }

    init(bundle: URL = Bundle.main.bundleURL, home: URL = FileManager.default.homeDirectoryForCurrentUser) {
        self.bundle = bundle
        self.home = home
        // Cache before the running app gets moved into the rollback directory.
        revision = Self.read(bundle.appendingPathComponent("Contents/Resources/release.json"))
    }

    var replacementReady: Bool {
        guard let revision,
              !FileManager.default.fileExists(atPath: home.appendingPathComponent(".orbit/.deploying").path),
              let next = Self.read(bundle.appendingPathComponent("Contents/Resources/release.json")),
              next != revision,
              next == Self.read(home.appendingPathComponent(".local/share/orbit/host/dist/release.json")),
              let info = NSDictionary(contentsOf: bundle.appendingPathComponent("Contents/Info.plist")),
              info["CFBundleIdentifier"] as? String == "local.orbit.workspace" else { return false }
        return true
    }

    var installed: Bool { bundle.standardizedFileURL == Self.installation }

    @MainActor func reopen(thread: String?, completion: @escaping @MainActor (Bool) -> Void) {
        guard installed, replacementReady else { completion(false); return }
        let config = NSWorkspace.OpenConfiguration()
        config.createsNewApplicationInstance = true
        config.activates = NSApp.isActive
        if let thread, let uuid = UUID(uuidString: thread) {
            config.arguments = ["--resume-thread", uuid.uuidString.lowercased()]
        }
        NSWorkspace.shared.openApplication(at: Self.installation, configuration: config) { app, error in
            let opened = error == nil && app != nil && app?.processIdentifier != ProcessInfo.processInfo.processIdentifier
            Task { @MainActor in completion(opened) }
        }
    }
}
