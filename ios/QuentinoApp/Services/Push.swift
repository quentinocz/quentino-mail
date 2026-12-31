import Foundation
import UIKit
import UserNotifications

/**
 Push přímo do aplikace.

 Upozornění posílá hlídač v Supabase (`supabase/hlidac`) přes Apple. Telefon
 mu jen řekne své číslo zařízení; adresu a klíč, se kterým to smí udělat,
 dostane z počítače sdílenou složkou (`hlidacUrl`, `hlidacTelefon`).

 V aplikaci podepsané volným účtem (SideStore) oprávnění k pushi chybí.
 Systém to ohlásí chybou, ta se ukáže v nastavení a všechno ostatní funguje
 dál.
 */
enum Push {
    private static let tokenKey = "pushToken"
    private static let sentKey = "pushOdeslano"
    private static let sentAtKey = "pushOdeslanoKdy"
    private static let errorKey = "pushChyba"

    static var url: String { Store.setting("hlidacUrl", "") ?? "" }
    static var key: String { Store.setting("hlidacTelefon", "") ?? "" }
    static var isReady: Bool { !url.isEmpty && !key.isEmpty }

    /// Přihlášený telefon nepotřebuje záložní upozornění z vlastní aplikace.
    static var isActive: Bool {
        isReady && (Store.setting(sentKey, "") ?? "") == signature(Store.setting(tokenKey, "") ?? "x")
    }

    private static func signature(_ token: String) -> String {
        token + "|" + url
    }

    /// Volá se při každém startu: číslo zařízení se může po obnově telefonu změnit.
    @MainActor
    static func start() {
        UIApplication.shared.registerForRemoteNotifications()
    }

    static func received(_ data: Data) {
        let token = data.map { String(format: "%02x", $0) }.joined()
        Store.setSetting(tokenKey, token)
        Store.setSetting(errorKey, "")
        Task { await sendToken() }
    }

    static func failed(_ error: Error) {
        Store.setSetting(tokenKey, "")
        let text = error.localizedDescription
        let missing = text.lowercased().contains("aps-environment")
        Store.setSetting(errorKey, missing
            ? "Tahle instalace push neumí — nainstaluj aplikaci z TestFlightu."
            : text)
    }

    /**
     Přihlásí telefon u hlídače. Po úspěchu se opakuje jednou za den, aby se
     telefon po případném smazání na straně hlídače sám vrátil.
     */
    static func sendToken() async {
        let token = Store.setting(tokenKey, "") ?? ""
        guard isReady, !token.isEmpty else { return }
        let last = Double(Store.setting(sentAtKey, "0") ?? "0") ?? 0
        if isActive, Date().timeIntervalSince1970 - last < 86_400 { return }
        let name = await MainActor.run { UIDevice.current.name }
        do {
            _ = try await call([
                "akce": "zarizeni", "token": token, "nazev": name, "prostredi": environment()
            ])
            Store.setSetting(sentKey, signature(token))
            Store.setSetting(sentAtKey, String(Date().timeIntervalSince1970))
            Store.setSetting(errorKey, "")
        } catch {
            Store.setSetting(errorKey, error.readableMessage)
        }
    }

    /// Aplikace z TestFlightu profil v balíčku nemá a jede přes ostrý server.
    private static func environment() -> String {
        guard let path = Bundle.main.path(forResource: "embedded", ofType: "mobileprovision"),
              let data = FileManager.default.contents(atPath: path) else { return "ostre" }
        let text = String(decoding: data, as: UTF8.self)
        guard let range = text.range(of: "<key>aps-environment</key>") else { return "ostre" }
        return text[range.upperBound...].prefix(80).contains("development") ? "zkusebni" : "ostre"
    }

    @discardableResult
    private static func call(_ body: [String: Any]) async throws -> [String: Any] {
        try await Http.dictionary(url, method: "POST", headers: ["x-hlidac": key], body: body, timeout: 30)
    }

    // MARK: - Nastavení

    static func status() async -> [String: Any] {
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        let allowed = settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional
        if isReady, !isActive { await sendToken() }

        let error = isReady && !isActive ? (Store.setting(errorKey, "") ?? "") : ""
        let phone: [String: Any] = ["povoleno": allowed, "prihlaseno": isActive, "chyba": error]
        let empty: [[String: Any]] = []
        return [
            "zapnuto": isReady, "projekt": "", "ok": isReady, "error": "", "beh": "",
            "ucty": empty, "telefony": empty, "apns": NSNull(), "ntfy": false, "push": NSNull(),
            "stary": false, "telefon": phone
        ]
    }

    static func test() async throws -> [String: Any] {
        guard isReady else { throw BridgeError.message("Hlídač zatím není zapnutý — zapni ho na počítači.") }
        await sendToken()
        return try await call(["akce": "test"])
    }
}
