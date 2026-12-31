import UIKit
import WebKit

/**
 Okno administrace Upgates pro společné jádro.

 Na Macu je to skryté okno Electronu, tady skrytý `WKWebView`. Přihlášení
 se pamatuje (stejně jako v prohlížeči), takže se obvykle nic neukáže.
 Když heslo uložené není, jádro si řekne o `ukaz` a okno se otevře přes
 celou obrazovku, dokud se člověk nepřihlásí nebo ho nezavře.
 */
@MainActor
final class Okna {
    static let shared = Okna()
    private var windows: [Int: Okno] = [:]

    func work(_ id: Int, _ action: String, _ options: [String: Any]) async throws -> Any? {
        if action == "zaloz" {
            windows[id] = Okno(id: id, title: options["titulek"] as? String ?? "Upgates")
            return true
        }
        guard let window = windows[id] else { throw BridgeError.message("Okno administrace už je zavřené.") }
        switch action {
        case "otevri":
            guard let url = URL(string: options["url"] as? String ?? "") else {
                throw BridgeError.message("Neplatná adresa administrace.")
            }
            try await window.open(url)
        case "skript":
            return try await window.evaluate(options["kod"] as? String ?? "")
        case "titulek":
            window.setTitle(options["text"] as? String ?? "")
        case "ukaz":
            window.show()
        case "schovej":
            window.hide()
        case "zavri":
            windows[id] = nil
            window.close()
        default:
            break
        }
        return true
    }

    fileprivate func closedByUser(_ id: Int) {
        guard let window = windows.removeValue(forKey: id) else { return }
        window.close()
        Jadro.shared.window(id, "zavreno", "")
    }
}

@MainActor
private final class Okno: NSObject, WKNavigationDelegate, UIAdaptivePresentationControllerDelegate {
    private static let size = CGSize(width: 1200, height: 900)

    private let id: Int
    private let web: WKWebView
    private var title: String
    private var screen: UINavigationController?
    private var loading: CheckedContinuation<Void, Error>?

    init(id: Int, title: String) {
        self.id = id
        self.title = title
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        // Administrace na mobilní podobu nemyslí a skripty z Macu znají tu velkou
        configuration.defaultWebpagePreferences.preferredContentMode = .desktop
        web = WKWebView(frame: CGRect(origin: .zero, size: Okno.size), configuration: configuration)
        super.init()
        web.navigationDelegate = self
        park()
    }

    /// Webview mimo okna systém přiškrtí; vloží se proto vedle viditelné plochy.
    private func park() {
        web.removeFromSuperview()
        web.translatesAutoresizingMaskIntoConstraints = true
        web.autoresizingMask = []
        web.frame = CGRect(origin: CGPoint(x: -Okno.size.width - 20, y: 0), size: Okno.size)
        let host = UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .flatMap { $0.windows }
            .first { $0.isKeyWindow }
        host?.addSubview(web)
    }

    func open(_ url: URL) async throws {
        settle(.success(()))
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
            loading = continuation
            web.load(URLRequest(url: url, timeoutInterval: 45))
        }
    }

    func evaluate(_ code: String) async throws -> Any? {
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Any?, Error>) in
            web.evaluateJavaScript(code) { value, error in
                if let error {
                    continuation.resume(throwing: error)
                } else {
                    continuation.resume(returning: value)
                }
            }
        }
    }

    func setTitle(_ text: String) {
        title = text
        screen?.topViewController?.title = text
    }

    func show() {
        guard screen == nil, let host = MediaPicker.topViewController() else { return }
        let page = UIViewController()
        page.title = title
        page.view.backgroundColor = .systemBackground
        web.removeFromSuperview()
        web.frame = page.view.bounds
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        page.view.addSubview(web)
        let close = UIAction { [weak self] _ in
            guard let self else { return }
            Okna.shared.closedByUser(self.id)
        }
        page.navigationItem.rightBarButtonItem = UIBarButtonItem(systemItem: .close, primaryAction: close)
        let navigation = UINavigationController(rootViewController: page)
        navigation.modalPresentationStyle = .pageSheet
        navigation.presentationController?.delegate = self
        screen = navigation
        host.present(navigation, animated: true)
    }

    func hide() {
        guard let shown = screen else { return }
        screen = nil
        park()
        shown.dismiss(animated: true)
    }

    func close() {
        settle(.failure(BridgeError.message("Okno administrace se zavřelo.")))
        web.stopLoading()
        web.navigationDelegate = nil
        web.removeFromSuperview()
        screen?.dismiss(animated: true)
        screen = nil
    }

    /// Stažení listu dolů je totéž co křížek.
    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        screen = nil
        Okna.shared.closedByUser(id)
    }

    private func settle(_ result: Result<Void, Error>) {
        guard let waiting = loading else { return }
        loading = nil
        waiting.resume(with: result)
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        Jadro.shared.window(id, "nacita", webView.url?.absoluteString ?? "")
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        Jadro.shared.window(id, "nacteno", webView.url?.absoluteString ?? "")
        settle(.success(()))
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        failed(error)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        failed(error)
    }

    /// Přerušené načtení znamená jen to, že stránka odskočila jinam.
    private func failed(_ error: Error) {
        let cancelled = (error as NSError).code == NSURLErrorCancelled
        Jadro.shared.window(id, "nacteno", web.url?.absoluteString ?? "")
        settle(cancelled ? .success(()) : .failure(error))
    }
}
