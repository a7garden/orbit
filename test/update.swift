import AppKit

@main
struct CheckUpdate {
    static func main() throws {
        let files = FileManager.default
        let home = files.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? files.removeItem(at: home) }
        let bundle = home.appendingPathComponent("orbit.app")
        let resource = bundle.appendingPathComponent("Contents/Resources/release.json")
        let host = home.appendingPathComponent(".local/share/orbit/host/dist/release.json")
        let marker = home.appendingPathComponent(".orbit/.deploying")
        for file in [host, marker, resource] {
            try files.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        }
        let info = bundle.appendingPathComponent("Contents/Info.plist")
        let props = ["CFBundleIdentifier": "local.orbit.workspace"]
        try PropertyListSerialization.data(fromPropertyList: props, format: .xml, options: 0).write(to: info)
        func release(_ char: String) throws -> Data {
            try JSONSerialization.data(withJSONObject: ["revision": String(repeating: char, count: 40)])
        }
        try release("a").write(to: resource)
        let initial = AppUpdate(bundle: bundle, home: home)
        precondition(!initial.installed && !initial.replacementReady)
        try release("b").write(to: resource)
        precondition(!initial.replacementReady)
        try release("b").write(to: host)
        precondition(initial.replacementReady)
        try Data().write(to: marker)
        precondition(!initial.replacementReady)
        try files.removeItem(at: marker)
        precondition(initial.replacementReady)
        precondition(!AppUpdate(bundle: bundle, home: home).replacementReady)
        try release("c").write(to: resource)
        precondition(!initial.replacementReady)
        try release("z").write(to: resource)
        try release("z").write(to: host)
        precondition(!initial.replacementReady)
        print("PASS: cached native revision, installation path, freeze, mismatch, malformed release")
    }
}
