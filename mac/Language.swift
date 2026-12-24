import Foundation

enum OrbitLanguage {
    static let codes = ["ko", "en", "ja", "zh-CN", "zh-TW"]
    static var current: String = {
        if let stored = UserDefaults.standard.string(forKey: "orbit.language"), codes.contains(stored) {
            return stored
        }
        let tag = Locale(identifier: Locale.preferredLanguages.first ?? "en")
        switch tag.language.languageCode?.identifier {
        case "ko": return "ko"
        case "ja": return "ja"
        case "zh": return tag.language.script?.identifier == "Hant" ? "zh-TW" : "zh-CN"
        default: return "en"
        }
    }()
    static let translations: [String: [String: String]] = {
        var result: [String: [String: String]] = [:]
        for code in codes where code != "ko" {
            guard let url = Bundle.main.url(forResource: code, withExtension: "json", subdirectory: "locales"),
                  let data = try? Data(contentsOf: url),
                  let entries = try? JSONDecoder().decode([String: String].self, from: data) else { continue }
            result[code] = entries
        }
        return result
    }()
}

func orbitText(_ source: String) -> String {
    let code = OrbitLanguage.current
    if code == "ko" { return source }
    return OrbitLanguage.translations[code]?[source] ?? OrbitLanguage.translations["en"]?[source] ?? source
}
