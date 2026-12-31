import Security
import SwiftUI
import WidgetKit

/// Čísla, která widgetu předala aplikace (`Widgets.swift`).
struct Prehled {
    var orders = 0
    var czk = 0.0
    var eur = 0.0
    var chat = 0
    var mail = 0
    var at: Date?

    static let sample = Prehled(orders: 7, czk: 9_840, eur: 58, chat: 2, mail: 5, at: Date())

    static func load(for date: Date) -> Prehled {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "cz.quentino.app.widget",
            kSecAttrAccount as String: "widget-prehled",
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var item: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data,
              let raw = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return Prehled() }

        var out = Prehled()
        out.chat = (raw["chat"] as? NSNumber)?.intValue ?? 0
        out.mail = (raw["posta"] as? NSNumber)?.intValue ?? 0
        out.at = (raw["kdy"] as? NSNumber).map { Date(timeIntervalSince1970: $0.doubleValue) }
        // Po půlnoci začíná nový den: včerejší tržby se nesmí tvářit jako dnešní
        if raw["den"] as? String == day(date) {
            out.orders = (raw["objednavky"] as? NSNumber)?.intValue ?? 0
            out.czk = (raw["czk"] as? NSNumber)?.doubleValue ?? 0
            out.eur = (raw["eur"] as? NSNumber)?.doubleValue ?? 0
        }
        return out
    }

    private static func day(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: date)
    }

    private static func money(_ value: Double, _ unit: String) -> String {
        let formatter = NumberFormatter()
        formatter.locale = Locale(identifier: "cs_CZ")
        formatter.numberStyle = .decimal
        formatter.maximumFractionDigits = 0
        return (formatter.string(from: NSNumber(value: value)) ?? "0") + " " + unit
    }

    /// Koruny a eura zvlášť — sečíst je dohromady by bylo číslo, které nikde není.
    var revenue: String {
        if eur <= 0 { return Prehled.money(czk, "Kč") }
        if czk <= 0 { return Prehled.money(eur, "€") }
        return Prehled.money(czk, "Kč") + " + " + Prehled.money(eur, "€")
    }

    var ordersLabel: String {
        orders == 1 ? "objednávka" : (2...4).contains(orders) ? "objednávky" : "objednávek"
    }
}

struct Zaznam: TimelineEntry {
    let date: Date
    let prehled: Prehled
}

struct Zdroj: TimelineProvider {
    func placeholder(in context: Context) -> Zaznam { Zaznam(date: Date(), prehled: .sample) }

    func getSnapshot(in context: Context, completion: @escaping (Zaznam) -> Void) {
        completion(Zaznam(date: Date(), prehled: context.isPreview ? .sample : .load(for: Date())))
    }

    /// Překreslení si říká aplikace; tady se jen pohlídá půlnoc a dvě hodiny ticha.
    func getTimeline(in context: Context, completion: @escaping (Timeline<Zaznam>) -> Void) {
        let now = Date()
        var entries = [Zaznam(date: now, prehled: .load(for: now))]
        let later = now.addingTimeInterval(2 * 3600)
        if let midnight = Calendar.current.date(byAdding: .day, value: 1, to: Calendar.current.startOfDay(for: now)),
           midnight < later {
            entries.append(Zaznam(date: midnight, prehled: .load(for: midnight)))
        }
        completion(Timeline(entries: entries, policy: .after(later)))
    }
}

private let navy = Color(red: 35 / 255, green: 40 / 255, blue: 73 / 255)

private extension View {
    /// iOS 17 chce pozadí widgetu zvlášť, starší systém ho kreslí jako obyčejné.
    @ViewBuilder
    func widgetBackground(_ color: Color) -> some View {
        if #available(iOS 17.0, *) {
            containerBackground(color, for: .widget)
        } else {
            padding().frame(maxWidth: .infinity, maxHeight: .infinity).background(color)
        }
    }
}

struct Pohled: View {
    @Environment(\.widgetFamily) private var family
    let entry: Zaznam

    private var data: Prehled { entry.prehled }

    var body: some View {
        switch family {
        case .accessoryRectangular: lockScreen
        case .accessoryInline: Text("\(data.orders) obj. · \(data.revenue)").widgetBackground(.clear)
        case .systemMedium: medium
        default: small
        }
    }

    private var lockScreen: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text("\(data.orders) \(data.ordersLabel)").font(.headline)
            Text(data.revenue).font(.subheadline)
            if data.chat > 0 { Text("\(data.chat)× čeká v chatu").font(.caption) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .widgetBackground(.clear)
    }

    private var numbers: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("DNES").font(.system(size: 10, weight: .semibold)).kerning(1).foregroundColor(.white.opacity(0.6))
            HStack(alignment: .firstTextBaseline, spacing: 5) {
                Text("\(data.orders)").font(.system(size: 36, weight: .bold)).foregroundColor(.white)
                Text(data.ordersLabel).font(.system(size: 12)).foregroundColor(.white.opacity(0.75))
            }
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            Text(data.revenue).font(.system(size: 15, weight: .semibold)).foregroundColor(.white)
                .lineLimit(2).minimumScaleFactor(0.7)
        }
    }

    private func waiting(_ count: Int, _ icon: String, _ text: String) -> some View {
        HStack(spacing: 6) {
            Image(systemName: icon).font(.system(size: 12)).frame(width: 16)
            Text("\(count)").font(.system(size: 14, weight: .semibold))
            Text(text).font(.system(size: 12)).lineLimit(1).minimumScaleFactor(0.7)
        }
        .foregroundColor(count > 0 ? .white : .white.opacity(0.45))
    }

    private var small: some View {
        VStack(alignment: .leading, spacing: 0) {
            numbers
            Spacer(minLength: 4)
            waiting(data.chat, "bubble.left.fill", data.chat > 0 ? "čeká v chatu" : "chat vyřízený")
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .widgetBackground(navy)
    }

    private var medium: some View {
        HStack(alignment: .top, spacing: 16) {
            numbers.frame(maxWidth: .infinity, alignment: .leading)
            VStack(alignment: .leading, spacing: 8) {
                Text("ČEKÁ").font(.system(size: 10, weight: .semibold)).kerning(1).foregroundColor(.white.opacity(0.6))
                Link(destination: URL(string: "quentino-mail://chat")!) {
                    waiting(data.chat, "bubble.left.fill", "v chatu")
                }
                Link(destination: URL(string: "quentino-mail://mail")!) {
                    waiting(data.mail, "envelope.fill", "nepřečtených")
                }
                Spacer(minLength: 0)
                if let at = data.at {
                    Text(at, style: .time).font(.system(size: 10)).foregroundColor(.white.opacity(0.45))
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .frame(maxHeight: .infinity, alignment: .top)
        .widgetBackground(navy)
    }
}

@main
struct QuentinoWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "cz.quentino.prehled", provider: Zdroj()) { entry in
            Pohled(entry: entry)
        }
        .configurationDisplayName("Quentino dnes")
        .description("Dnešní objednávky, tržby a kdo čeká na odpověď.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline])
    }
}
