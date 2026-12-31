import Foundation

/**
 Kanály synchronizace. Zálohu dělá společné jádro (`Channels+Jadro.swift`).

 Rozhraní volá totéž co na počítači. Rozdíl je jen v tom, odkud se bere
 soubor a složka: místo systémového dialogu Electronu se otevře výběr
 v aplikaci Soubory.
 */
extension Bridge {
    func registerSyncChannels() {
        // MARK: Synchronizace složkou

        register("appsync:get") { _ in AppSync.config() }
        register("appsync:save") { args in AppSync.saveConfig(args.first as? [String: Any] ?? [:]) }
        register("appsync:run") { _ in
            await Task.detached(priority: .utility) { AppSync.run() }.value
        }
        register("appsync:pickFolder") { _ in
            guard let url = await MediaPicker.pickFolder() else { return NSNull() }
            try AppSync.rememberFolder(url)
            return url.path
        }
    }
}

/// Záloha čekající na heslo. Aktér proto, že mezi výběrem souboru a zadáním
/// hesla je celá jedna obrazovka a mezitím může přijít jiné volání.
actor PendingImport {
    static let shared = PendingImport()
    private var data: [String: Any]?

    func hold(_ value: [String: Any]) { data = value }
    func clear() { data = nil }

    func take() -> [String: Any]? {
        let value = data
        data = nil
        return value
    }
}
