import Foundation
import WebKit

/// Serves the game's files from the `web` folder inside the app bundle under
/// the address jb://app/. A real origin (rather than file://) lets the page
/// fetch its own audio and keeps its storage in one stable place.
final class BundleFiles: NSObject, WKURLSchemeHandler {
    static let scheme = "jb"

    private let root: URL? = Bundle.main.resourceURL?.appendingPathComponent("web", isDirectory: true).standardizedFileURL

    private static let contentTypes: [String: String] = [
        "html": "text/html; charset=utf-8",
        "js": "text/javascript; charset=utf-8",
        "css": "text/css; charset=utf-8",
        "json": "application/json",
        "webmanifest": "application/manifest+json",
        "png": "image/png",
        "svg": "image/svg+xml",
        "mp3": "audio/mpeg",
        "woff2": "font/woff2",
        "txt": "text/plain; charset=utf-8",
    ]

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url else {
            urlSchemeTask.didFailWithError(URLError(.badURL))
            return
        }
        var path = url.path
        if path.isEmpty || path == "/" { path = "/index.html" }

        var body = Data()
        var status = 404
        var type = "text/plain; charset=utf-8"
        if let root = root {
            let file = root.appendingPathComponent(String(path.dropFirst())).standardizedFileURL
            // Never serve anything outside the web folder.
            if file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) {
                body = data
                status = 200
                type = Self.contentTypes[file.pathExtension.lowercased()] ?? "application/octet-stream"
            }
        }

        let headers = [
            "Content-Type": type,
            "Content-Length": String(body.count),
            "Cache-Control": "no-cache",
        ]
        guard let response = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers) else {
            urlSchemeTask.didFailWithError(URLError(.unknown))
            return
        }
        urlSchemeTask.didReceive(response)
        urlSchemeTask.didReceive(body)
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {
        // Every request is answered in one go in `start`, so there is nothing to cancel.
    }
}
