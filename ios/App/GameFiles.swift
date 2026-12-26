import Foundation
import UniformTypeIdentifiers
import WebKit

/// Poslužuje igru iz paketa aplikacije. Adresa `file://` ne dolazi u obzir, jer na njoj WebKit
/// ne pokreće module ni Web Workere, a spremljeni svjetovi trebaju stalno podrijetlo.
final class GameFiles: NSObject, WKURLSchemeHandler {
    static let scheme = "minecode"
    static let home = URL(string: "minecode://igra/index.html")!

    private let root = Bundle.main.bundleURL.appendingPathComponent("dist", isDirectory: true).standardizedFileURL

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        let file = root.appendingPathComponent(url.path).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        let headers = [
            "Content-Type": Self.mimeType(of: file.pathExtension),
            "Content-Length": String(data.count),
            "Cache-Control": "no-cache",
        ]
        guard let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers) else { return }
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }

    /// Datoteke se isporučuju odmah, pa se nema što prekinuti.
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

    private static func mimeType(of ext: String) -> String {
        switch ext {
        case "html": return "text/html; charset=utf-8"
        case "js": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "webmanifest": return "application/manifest+json"
        default: return UTType(filenameExtension: ext)?.preferredMIMEType ?? "application/octet-stream"
        }
    }
}
