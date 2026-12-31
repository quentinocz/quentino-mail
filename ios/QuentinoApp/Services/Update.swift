import Foundation
import UIKit

/**
 Nová verze přímo v aplikaci.

 Sestavení na GitHubu po nahrání do TestFlightu přiloží k vydání malý soubor
 `testflight.json` (verze, číslo sestavení, kdy se nahrálo). Aplikace se na
 něj podívá a nabídne tentýž proužek jako na počítači. Klepnutí otevře
 TestFlight, kde se nová verze nainstaluje; kdo tam má zapnuté automatické
 aktualizace, nemusí dělat ani to.

 V aplikaci mimo TestFlight se nic nenabízí — nebylo by odkud ji vzít.
 */
enum Update {
    private static let repo = "quentinocz/quentino-mail"
    private static let skipKey = "updateSkip"
    private static let autoKey = "updateAuto"
    /// Apple nahrané sestavení ještě zpracovává; dřív by v TestFlightu nebylo.
    private static let processing: TimeInterval = 25 * 60

    private static var latest = ""
    private static var notes = ""
    private static var link = ""
    private static var newer = false
    private static var checkedAt = ""
    private static var problem = ""
    private static var lastCheck = Date.distantPast

    private static func info(_ key: String) -> String {
        Bundle.main.object(forInfoDictionaryKey: key) as? String ?? ""
    }

    static var isTestFlight: Bool {
        Bundle.main.appStoreReceiptURL?.lastPathComponent == "sandboxReceipt"
            && Bundle.main.path(forResource: "embedded", ofType: "mobileprovision") == nil
    }

    static func state() -> [String: Any] {
        return [
            "current": info("CFBundleShortVersionString"), "latest": latest, "notes": notes, "url": link,
            "asset": newer ? "TestFlight" : "", "size": 0, "newer": newer, "checking": false,
            "downloading": false, "progress": 0, "ready": newer ? "testflight" : "", "error": problem,
            "checkedAt": checkedAt, "auto": Store.bool(autoKey, true), "repo": repo,
            "canInstall": isTestFlight
        ]
    }

    /// Po startu a pak nejvýš jednou za šest hodin.
    static func checkIfDue() async {
        guard isTestFlight, Store.bool(autoKey, true), Date().timeIntervalSince(lastCheck) > 6 * 3600 else { return }
        _ = await check()
    }

    static func check() async -> [String: Any] {
        lastCheck = Date()
        problem = ""
        do {
            let headers = ["Accept": "application/vnd.github+json", "User-Agent": "QuentinoApp"]
            let releases = try await Http.array(
                "https://api.github.com/repos/\(repo)/releases?per_page=15", headers: headers
            )
            for release in releases {
                let assets = release["assets"] as? [[String: Any]] ?? []
                guard let file = assets.first(where: { ($0["name"] as? String) == "testflight.json" }),
                      let address = file["browser_download_url"] as? String else { continue }
                let data = try await Http.dictionary(address)
                let uploaded = Double("\(data["nahrano"] ?? 0)") ?? 0
                if Date().timeIntervalSince1970 - uploaded < processing { continue }
                latest = data["verze"] as? String ?? ""
                link = data["odkaz"] as? String ?? "itms-beta://"
                notes = String((release["body"] as? String ?? "").prefix(2000))
                break
            }
            let current = info("CFBundleShortVersionString")
            newer = !latest.isEmpty && latest != (Store.setting(skipKey, "") ?? "")
                && latest.compare(current, options: .numeric) == .orderedDescending
        } catch {
            problem = error.readableMessage
        }
        checkedAt = Formats.iso()
        Bridge.notify("update:changed", state())
        return state()
    }

    @MainActor
    static func install() async -> [String: Any] {
        let target = URL(string: link) ?? URL(string: "itms-beta://")
        if let target {
            let opened = await UIApplication.shared.open(target)
            if !opened { problem = "TestFlight se nepodařilo otevřít — otevři ho z plochy." }
        }
        return state()
    }

    static func skip(_ version: String) -> [String: Any] {
        Store.setSetting(skipKey, version)
        newer = false
        return state()
    }

    static func setAuto(_ on: Bool) -> [String: Any] {
        Store.setSetting(autoKey, on ? "1" : "0")
        return state()
    }
}
