import SwiftUI
import UIKit
import UniformTypeIdentifiers
import WebKit

/**
 Hostitel webového rozhraní.

 Stránka se nenačítá přes `file://` — ten má v `WKWebView` omezený přístup
 k vlastním souborům a rozbil by načítání modulů. Používá se vlastní schéma
 `quentino://`, které obsluhuje `AppSchemeHandler` a servíruje soubory
 z balíčku aplikace. Prohlížeč se tak chová, jako by šlo o běžný web.
 */
struct WebHost: UIViewRepresentable {
    let bridge: Bridge

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(AppSchemeHandler(), forURLScheme: "quentino")

        // Most do nativní části: rozhraní volá `window.api.invoke(kanál, …)`
        // úplně stejně jako na počítači.
        let controller = WKUserContentController()
        controller.add(bridge, name: "quentino")
        controller.addUserScript(WKUserScript(
            // Idiom zařízení jde do rozhraní rovnou — je to jediný spolehlivý
            // zdroj, dokud se nenačte stránka
            source: Bridge.shim(formFactor: UIDevice.current.userInterfaceIdiom == .pad ? "tablet" : "phone"),
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        ))
        config.userContentController = controller
        config.allowsInlineMediaPlayback = true
        // Náhled střihu pouští dvě videa za sebou sám; bez tohohle by druhé čekalo na klepnutí
        config.mediaTypesRequiringUserActionForPlayback = []
        config.defaultWebpagePreferences.allowsContentJavaScript = true

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.isOpaque = false
        webView.backgroundColor = .systemBackground
        webView.scrollView.bounces = false
        webView.scrollView.keyboardDismissMode = .interactive
        webView.scrollView.automaticallyAdjustsScrollIndicatorInsets = false
        Klavesnice.shared.attach(webView)
        // Odsazení pod stavový řádek si počítá rozhraní samo z
        // `env(safe-area-inset-*)`. Kdyby ho WKWebView přidal ještě jednou
        // svým vlastním, sečetlo by se to a hlavička by se propadla dolů.
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        #if DEBUG
        if #available(iOS 16.4, *) { webView.isInspectable = true }
        #endif

        webView.uiDelegate = Dotazy.shared
        bridge.attach(webView: webView)
        webView.load(URLRequest(url: URL(string: "quentino://app/index.html")!))
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) { }
}

/**
 Potvrzovací okna rozhraní (`window.confirm`, `alert`, `prompt`).

 Bez téhle obsluhy je WKWebView tiše zahodí a `confirm` vrátí „ne" — „opravdu
 smazat?" i „vydat další poukaz?" se pak na telefonu tvářily, že nic nedělají.
 */
@MainActor
final class Dotazy: NSObject, WKUIDelegate {
    static let shared = Dotazy()

    private func show(_ alert: UIAlertController, otherwise: () -> Void) {
        guard let host = MediaPicker.topViewController() else { return otherwise() }
        host.present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        show(alert) { completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Zrušit", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        show(alert) { completionHandler(false) }
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String,
                 defaultText: String?, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping (String?) -> Void) {
        let alert = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
        alert.addTextField { $0.text = defaultText }
        alert.addAction(UIAlertAction(title: "Zrušit", style: .cancel) { _ in completionHandler(nil) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in
            completionHandler(alert.textFields?.first?.text ?? "")
        })
        show(alert) { completionHandler(nil) }
    }
}

/**
 Videa, zvuky a písma z dat aplikace (`quentino://soubor/?p=cesta`).

 Posílají se po částech, jak si o ně přehrávač řekne hlavičkou `Range` —
 jinak by v něm nešlo přeskakovat a celé video by leželo v paměti. Vydá se
 jen soubor ze složky aplikace, stejně jako to na Macu hlídá `mediafile.ts`.
 */
@MainActor
final class SouborHandler {
    static let shared = SouborHandler()
    private static let piece = 512 * 1024
    /// Rozdělané odpovědi; po `stop` už se do úlohy nesmí zapsat ani bajt.
    private var running: Set<ObjectIdentifier> = []

    func stop(_ task: WKURLSchemeTask) { running.remove(ObjectIdentifier(task)) }

    func start(_ task: WKURLSchemeTask, _ url: URL) {
        let raw = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "p" }?.value ?? ""
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        let root = support.appendingPathComponent("Quentino").standardizedFileURL.path + "/"
        guard let found = Files.resolve(raw) else { return task.didFailWithError(URLError(.fileDoesNotExist)) }
        let file = URL(fileURLWithPath: found).standardizedFileURL
        guard file.path.hasPrefix(root), let handle = try? FileHandle(forReadingFrom: file),
              let size = try? handle.seekToEnd(), size > 0 else {
            return task.didFailWithError(URLError(.noPermissionsToReadFile))
        }

        var from: UInt64 = 0
        var to = size - 1
        let wanted = task.request.value(forHTTPHeaderField: "Range")
        if let wanted, wanted.hasPrefix("bytes=") {
            let ends = wanted.dropFirst(6).split(separator: "-", omittingEmptySubsequences: false)
            if let first = ends.first.flatMap({ UInt64($0) }) {
                from = min(first, size - 1)
                if ends.count > 1, let last = UInt64(ends[1]) { to = min(max(last, from), size - 1) }
            } else if ends.count > 1, let tail = UInt64(ends[1]) {
                from = size > tail ? size - tail : 0
            }
        }
        var headers = [
            "Content-Type": UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream",
            "Content-Length": String(to - from + 1), "Accept-Ranges": "bytes", "Access-Control-Allow-Origin": "*"
        ]
        if wanted != nil { headers["Content-Range"] = "bytes \(from)-\(to)/\(size)" }
        guard let response = HTTPURLResponse(url: url, statusCode: wanted == nil ? 200 : 206, httpVersion: "HTTP/1.1", headerFields: headers),
              (try? handle.seek(toOffset: from)) != nil else {
            return task.didFailWithError(URLError(.cannotOpenFile))
        }
        running.insert(ObjectIdentifier(task))
        task.didReceive(response)
        send(task, handle, left: to - from + 1)
    }

    private func send(_ task: WKURLSchemeTask, _ handle: FileHandle, left: UInt64) {
        let key = ObjectIdentifier(task)
        guard running.contains(key) else { return }
        guard left > 0, let data = try? handle.read(upToCount: Int(min(left, UInt64(Self.piece)))), !data.isEmpty else {
            running.remove(key)
            return task.didFinish()
        }
        task.didReceive(data)
        // Další kus až v příštím kole, ať mezitím může přijít `stop`
        DispatchQueue.main.async { self.send(task, handle, left: left - UInt64(data.count)) }
    }
}

/**
 Servíruje sestavené rozhraní z balíčku aplikace.

 Soubory leží v `Resources/renderer` — tam je do balíčku zkopíruje sestavení
 (stejný výstup, jaký na počítači načítá Electron).
 */
final class AppSchemeHandler: NSObject, WKURLSchemeHandler {
    private static let mimeTypes: [String: String] = [
        "html": "text/html; charset=utf-8",
        "js": "text/javascript; charset=utf-8",
        "mjs": "text/javascript; charset=utf-8",
        "css": "text/css; charset=utf-8",
        "json": "application/json; charset=utf-8",
        "svg": "image/svg+xml",
        "png": "image/png",
        "jpg": "image/jpeg",
        "jpeg": "image/jpeg",
        "gif": "image/gif",
        "webp": "image/webp",
        "ico": "image/x-icon",
        "woff": "font/woff",
        "woff2": "font/woff2",
        "ttf": "font/ttf",
        "map": "application/json; charset=utf-8"
    ]

    /// Kořen se hledá dvakrát: podle toho, jestli se rozhraní do balíčku
    /// dostalo jako složka `renderer`, nebo se soubory rozsypaly do kořene.
    private static let root: URL = {
        if let folder = Bundle.main.url(forResource: "renderer", withExtension: nil),
           FileManager.default.fileExists(atPath: folder.appendingPathComponent("index.html").path) {
            return folder
        }
        return Bundle.main.bundleURL
    }()

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return task.didFailWithError(URLError(.badURL)) }
        if url.host == "soubor" { return SouborHandler.shared.start(task, url) }

        var relative = url.path.isEmpty || url.path == "/" ? "index.html" : String(url.path.dropFirst())
        if relative.hasSuffix("/") { relative += "index.html" }
        relative = relative.removingPercentEncoding ?? relative

        // Cesty se skládají po komponentách; `URL(string:relativeTo:)` by
        // u kořene bez lomítka poslední komponentu nahradilo místo připojení.
        var file = Self.root
        for part in relative.split(separator: "/") where part != ".." {
            file.appendPathComponent(String(part))
        }

        guard var data = try? Data(contentsOf: file) else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }

        let type = Self.mimeTypes[file.pathExtension.lowercased()] ?? "application/octet-stream"
        if file.pathExtension.lowercased() == "html" { data = Self.patchPolicy(data) }
        // Odpověď musí nést hlavičku Content-Type. Bez ní WKWebView u vlastního
        // schématu obsah nepozná a HTML ukáže jako obyčejný text.
        let response = HTTPURLResponse(
            url: url,
            statusCode: 200,
            httpVersion: "HTTP/1.1",
            headerFields: [
                "Content-Type": type,
                "Content-Length": String(data.count),
                "Cache-Control": "no-cache",
                "Access-Control-Allow-Origin": "*"
            ]
        )!
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) { SouborHandler.shared.stop(task) }

    /**
     Pravidla obsahu (CSP) přepsaná pro iOS.

     Hlavička v `index.html` je psaná pro Electron — počítá s `file://`
     a vývojovým serverem na localhostu. Tady stránka běží pod vlastním
     schématem `quentino:`, kterému se musí povolit skripty, styly
     i vstřikovaný můstek, jinak zůstane bílá obrazovka.

     Dělá se to při servírování, ne při sestavení: kdyby se krok v CI
     někdy zapomněl, aplikace se tím nerozbije.
     */
    private static let policy = [
        "default-src 'self' quentino:",
        "script-src 'self' quentino: 'unsafe-inline'",
        "style-src 'self' quentino: 'unsafe-inline'",
        "img-src 'self' quentino: data: https:",
        "font-src 'self' quentino: data:",
        "media-src 'self' quentino: data: blob:",
        "frame-src 'self' data: about:",
        "connect-src 'self' quentino: data: https:"
    ].joined(separator: "; ")

    private static func patchPolicy(_ data: Data) -> Data {
        guard var html = String(data: data, encoding: .utf8), html.contains("Content-Security-Policy") else {
            return data
        }
        html = html.replacingOccurrences(
            of: "<meta http-equiv=\"Content-Security-Policy\"[^>]*>",
            with: "<meta http-equiv=\"Content-Security-Policy\" content=\"\(policy)\">",
            options: [.regularExpression, .caseInsensitive]
        )
        return Data(html.utf8)
    }
}
