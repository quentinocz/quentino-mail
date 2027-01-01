import Foundation

/**
 Návštěvnost z Google Analytics pro AI Přehled.

 Nastavení, přihlášení servisním účtem i samotné reporty dělá společné
 jádro (`src/main/ga4.ts`) — stejný klíč a stejná čísla jako na Macu.
 Dotaz jde ven nejvýš jednou denně, hlídá si to jádro samo.
 */
enum Ga4 {
    static func snapshot(force: Bool = false) async -> [String: Any]? {
        (try? await Jadro.shared.call("ga4:snapshot", [force])) as? [String: Any]
    }
}
