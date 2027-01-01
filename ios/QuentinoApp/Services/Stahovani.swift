import UIKit
import WebKit

/**
 Faktury z administrace Upgates.

 Administrace pozná, jestli na adresu někdo klikl, nebo se na ni ptá program
 — programu fakturu nedá. Otevře se proto ve skrytém prohlížeči se stejným
 přihlášením, jaké má okno administrace (`Okna.swift`), a PDF se místo
 zobrazení stáhne.
 */
@MainActor
final class Stahovani: NSObject, WKNavigationDelegate, WKDownloadDelegate {
    static let shared = Stahovani()

    private var web: WKWebView?
    private var queue: Task<Void, Never>?
    private var waiting: CheckedContinuation<[String: Any], Error>?
    private var ticket = 0
    private var status = 200
    private var type = ""
    private var file: URL?

    /// Po jedné: okno je jedno a administrace víc dotazů naráz stejně brzdí.
    func fetch(_ address: String) async throws -> Any? {
        guard let url = URL(string: address) else { throw BridgeError.message("Neplatná adresa faktury.") }
        let before = queue
        let job = Task { @MainActor () -> Result<[String: Any], Error> in
            await before?.value
            do { return .success(try await self.load(url)) } catch { return .failure(error) }
        }
        queue = Task { _ = await job.value }
        return try await job.value.get()
    }

    private func load(_ url: URL) async throws -> [String: Any] {
        let view = browser()
        ticket += 1
        let mine = ticket
        status = 200
        type = ""
        file = nil
        Task {
            try? await Task.sleep(nanoseconds: 35_000_000_000)
            if self.ticket == mine { self.settle(.failure(BridgeError.message("Administrace fakturu do 35 s nevydala."))) }
        }
        return try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<[String: Any], Error>) in
            waiting = continuation
            view.load(URLRequest(url: url, timeoutInterval: 30))
        }
    }

    private func browser() -> WKWebView {
        if let web { return web }
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.defaultWebpagePreferences.preferredContentMode = .desktop
        let view = WKWebView(frame: CGRect(x: -1220, y: 0, width: 1200, height: 900), configuration: configuration)
        view.navigationDelegate = self
        // Mimo obrazovku, ale v okně: prohlížeč bez okna systém přiškrtí
        UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .flatMap { $0.windows }
            .first { $0.isKeyWindow }?
            .addSubview(view)
        web = view
        return view
    }

    private func settle(_ result: Result<[String: Any], Error>) {
        guard let done = waiting else { return }
        waiting = nil
        done.resume(with: result)
    }

    private func answer(_ body: Data) -> [String: Any] {
        ["status": status, "typ": type, "telo": body.base64EncodedString()]
    }

    // MARK: - Stránka

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse) async -> WKNavigationResponsePolicy {
        guard navigationResponse.isForMainFrame else { return .allow }
        status = (navigationResponse.response as? HTTPURLResponse)?.statusCode ?? 200
        type = navigationResponse.response.mimeType ?? ""
        return type.contains("html") || type.hasPrefix("text/") ? .allow : .download
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        webView.evaluateJavaScript("document.documentElement.outerHTML") { [weak self] value, _ in
            guard let self else { return }
            self.settle(.success(self.answer(Data((value as? String ?? "").utf8))))
        }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { failed(error) }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        failed(error)
    }

    /// Navigace, ze které se stalo stahování, hlásí přerušení — to chyba není.
    private func failed(_ error: Error) {
        let code = (error as NSError).code
        if code == 102 || code == NSURLErrorCancelled { return }
        settle(.failure(error))
    }

    // MARK: - Soubor

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String) async -> URL? {
        let target = Files.scratch.appendingPathComponent("faktura-\(UUID().uuidString).pdf")
        file = target
        return target
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let file else { return }
        let data = (try? Data(contentsOf: file)) ?? Data()
        try? FileManager.default.removeItem(at: file)
        settle(.success(answer(data)))
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        settle(.failure(error))
    }
}
