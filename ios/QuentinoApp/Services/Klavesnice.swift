import UIKit
import WebKit

/**
 Klávesnice: stránka se neposouvá, jen se zkrátí.

 WKWebView při psaní posune celou stránku nahoru, aby bylo vidět pole. Hlavička
 tím uteče z obrazovky a po zavření klávesnice se stránka vrátí jen někdy.
 Posun se proto drží na nule a rozhraní dostane výšku klávesnice — rozvržení
 se zkrátí samo (`klavesnice.ts`).
 */
@MainActor
final class Klavesnice: NSObject, UIScrollViewDelegate {
    static let shared = Klavesnice()
    private weak var webView: WKWebView?

    func attach(_ webView: WKWebView) {
        self.webView = webView
        webView.scrollView.delegate = self
        let center = NotificationCenter.default
        center.removeObserver(self)
        center.addObserver(self, selector: #selector(changed(_:)),
                           name: UIResponder.keyboardWillChangeFrameNotification, object: nil)
        center.addObserver(self, selector: #selector(hidden(_:)),
                           name: UIResponder.keyboardWillHideNotification, object: nil)
    }

    @objc private func changed(_ note: Notification) {
        guard let view = webView, let window = view.window,
              let value = note.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue else { return }
        let keyboard = view.convert(window.convert(value.cgRectValue, from: nil), from: window)
        // Plovoucí klávesnice na iPadu nic nezakrývá odspodu — tam se nezkracuje
        let docked = keyboard.maxY >= view.bounds.maxY - 1
        send(docked ? max(0, view.bounds.maxY - keyboard.minY) : 0)
    }

    @objc private func hidden(_ note: Notification) { send(0) }

    private func send(_ height: CGFloat) {
        Bridge.current?.emit("telefon:klavesnice", ["vyska": Double(height)])
        webView?.scrollView.contentOffset = .zero
    }

    func scrollViewDidScroll(_ scrollView: UIScrollView) {
        if scrollView.contentOffset != .zero { scrollView.contentOffset = .zero }
    }
}
