import Foundation
import WidgetKit

/**
 Čísla pro widget na ploše.

 Widget je zvláštní program a do databáze aplikace nevidí. Předává se mu
 proto malý balíček přes klíčenku ve sdílené skupině — na rozdíl od App
 Groups k ní není potřeba nic nastavovat v účtu u Applu. Jsou v něm jen
 součty, žádní zákazníci.
 */
enum Widgets {
    static let key = "widget-prehled"
    private static var last = ""
    private static var unanswered = 0
    private static var lastChat = Date.distantPast

    private static func today() -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: Date())
    }

    private static func cancelled(_ status: String) -> Bool {
        status.range(of: "storn|zru[šs]en|vr[áa]cen|cancel|refund", options: [.regularExpression, .caseInsensitive]) != nil
    }

    /// Spočítá čísla a předá je; stejná se podruhé neposílají.
    static func refresh() async {
        let day = today()
        let rows = (try? SQLite.shared.query(
            "SELECT status, currency, total FROM shop_orders WHERE substr(created_at, 1, 10) = ?", [.text(day)])) ?? []
        var orders = 0
        var revenue: [String: Double] = [:]
        for row in rows where !cancelled(row["status"] as? String ?? "") {
            orders += 1
            let currency = (row["currency"] as? String ?? "CZK").uppercased()
            revenue[currency, default: 0] += row["total"] as? Double ?? Double(row["total"] as? Int ?? 0)
        }
        if Chat.isReady, Date().timeIntervalSince(lastChat) > 60 {
            if let state = try? await Chat.unreadTotal() {
                unanswered = state["conversations"] as? Int ?? 0
                lastChat = Date()
            }
        }
        let mail = ((try? SQLite.shared.query(
            "SELECT COUNT(*) AS n FROM messages WHERE folder = 'INBOX' AND seen = 0 AND archived = 0"
        ))?.first?["n"] as? Int) ?? 0

        let numbers: [String: Any] = [
            "den": day, "objednavky": orders,
            "czk": revenue["CZK"] ?? 0, "eur": revenue["EUR"] ?? 0,
            "chat": unanswered, "posta": mail
        ]
        guard let stamp = text(numbers), stamp != last else { return }
        var out = numbers
        out["kdy"] = Date().timeIntervalSince1970
        guard let value = text(out) else { return }
        Secrets.shareWithWidget(key, value)
        last = stamp
        WidgetCenter.shared.reloadAllTimelines()
    }

    private static func text(_ value: [String: Any]) -> String? {
        guard let data = try? JSONSerialization.data(withJSONObject: value, options: [.sortedKeys]) else { return nil }
        return String(decoding: data, as: UTF8.self)
    }
}
