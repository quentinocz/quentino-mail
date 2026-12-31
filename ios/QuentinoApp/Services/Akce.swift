import UIKit
import UserNotifications

/**
 Tlačítka přímo v upozornění.

 Chat: odpověď se napíše rovnou do oznámení a odejde bez otevření
 aplikace. Objednávka: „Zavolat" vytočí zákazníka. Číslo v upozornění
 není — jde přes servery Applu a na zamčené obrazovce ho vidí kdokoli —
 dohledá se až tady, v objednávkách uložených v telefonu.
 */
enum Akce {
    static let chat = "CHAT"
    static let order = "OBJEDNAVKA"
    private static let reply = "odpovedet"
    private static let phone = "zavolat"

    static func register() {
        let answer = UNTextInputNotificationAction(
            identifier: reply, title: "Odpovědět", options: [.authenticationRequired],
            textInputButtonTitle: "Odeslat", textInputPlaceholder: "Napiš odpověď…")
        let ring = UNNotificationAction(identifier: phone, title: "Zavolat zákazníkovi", options: [.foreground])
        UNUserNotificationCenter.current().setNotificationCategories([
            UNNotificationCategory(identifier: chat, actions: [answer], intentIdentifiers: []),
            UNNotificationCategory(identifier: order, actions: [ring], intentIdentifiers: [])
        ])
    }

    /// Vrátí `false`, když šlo o obyčejné klepnutí.
    static func handle(_ response: UNNotificationResponse) async -> Bool {
        let content = response.notification.request.content
        let link = content.userInfo["link"] as? String ?? ""
        switch response.actionIdentifier {
        case reply:
            let text = (response as? UNTextInputNotificationResponse)?.userText ?? ""
            await answer(link: link, text: text, who: content.title)
            return true
        case phone:
            await call(number: content.userInfo["cislo"] as? String ?? "", link: link)
            return true
        default:
            return false
        }
    }

    private static func query(_ link: String, _ name: String) -> String {
        URLComponents(string: link)?.queryItems?.first { $0.name == name }?.value ?? ""
    }

    /**
     Odešle odpověď do chatu.

     Když to nejde, řekne se to hned a s textem — jinak by si člověk myslel,
     že zákazník odpověď má.
     */
    private static func answer(link: String, text: String, who: String) async {
        let clean = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty else { return }
        let task = await UIApplication.shared.beginBackgroundTask(withName: "odpověď na chat")
        do {
            let id = query(link, "id")
            guard !id.isEmpty else { throw BridgeError.message("Upozornění nenese konverzaci.") }
            _ = try await Chat.send(id, clean, personId: nil)
            Bridge.notify("chat:changed")
            await Widgets.refresh()
        } catch {
            Notify.showLocal(title: "Odpověď neodešla: \(who)", body: "\(error.readableMessage)\n„\(clean)“",
                             id: "chat-chyba-\(UUID().uuidString)", link: link)
        }
        await UIApplication.shared.endBackgroundTask(task)
    }

    private static func call(number: String, link: String) async {
        var found = phoneNumber(number)
        if found.isEmpty, !number.isEmpty {
            // Nová objednávka v telefonu ještě být nemusí
            _ = await OrderFeed.refreshDue(force: true)
            found = phoneNumber(number)
        }
        let digits = found.filter { $0.isNumber || $0 == "+" }
        await MainActor.run {
            if !digits.isEmpty, let url = URL(string: "tel:\(digits)") {
                UIApplication.shared.open(url)
            } else if let url = URL(string: link) {
                UIApplication.shared.open(url)
            }
        }
        if digits.isEmpty {
            Notify.showLocal(title: "Telefon jsem nenašel",
                             body: "U objednávky \(number) číslo zatím není — otevřel jsem ji.",
                             id: "tel-\(number)", link: link)
        }
    }

    private static func phoneNumber(_ code: String) -> String {
        guard !code.isEmpty else { return "" }
        return OrderFeed.contact(["orderCode": code])["phone"] as? String ?? ""
    }
}
