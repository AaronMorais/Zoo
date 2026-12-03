import Foundation

/// The player's progress as one JSON file in Application Support. The page
/// also keeps a copy in its own storage; this one is the copy iOS never clears.
enum SaveFile {
    private static var url: URL? {
        guard let folder = try? FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true) else {
            return nil
        }
        return folder.appendingPathComponent("junglebox-save.json")
    }

    static func read() -> String? {
        guard let url = url, let data = try? Data(contentsOf: url) else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static func write(_ json: String) {
        guard let url = url, let data = json.data(using: .utf8) else { return }
        try? data.write(to: url, options: .atomic)
    }
}
