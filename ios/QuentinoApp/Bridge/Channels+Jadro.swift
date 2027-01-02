import Foundation
import UIKit

/**
 Kanály, které obsluhuje společné jádro — tentýž kód jako na Macu.

 Registrují se až po ostatních: co tu je, má přednost před dřívější
 podobou ve Swiftu.
 */
extension Bridge {
    /// Předá volání jádru beze změny. Seznam čte i `scripts/preflight.mjs`.
    private func forward(_ channels: [String]) {
        for channel in channels {
            register(channel) { args in try await Jadro.shared.call(channel, args) }
        }
    }

    func registerCoreChannels() {
        forward([
            "settings:get", "settings:save", "odeslani:stav",
            "ga4:get", "ga4:save", "ga4:test", "ga4:apps", "ga4:diagnostics", "ga4:detail",
            "modely:stav", "modely:nastav", "modely:zkontroluj", "modely:odloz", "modely:videno",
            "vault:status", "vault:set", "vault:forget", "vault:reveal",
            "vouchers:forOrder", "vouchers:mailForOrder", "vouchers:mailTexts", "vouchers:saveMailTexts",
            "vouchers:use", "vouchers:useCustom", "vouchers:release",
            "sledovani:seznam", "sledovani:prehled", "sledovani:zkontroluj", "sledovani:nastavCislo", "sledovani:odeber",
            "reviews:state", "reviews:save", "reviews:delete", "reviews:move", "reviews:publish", "reviews:pull",
            "reviews:translate", "reviews:path", "reviews:nextSort",
            "ig:planned", "ig:keSchvaleni", "ig:alerts", "ig:skrytAlerty", "ig:approve", "ig:planMove", "ig:hromadne",
            "ig:drafts", "ig:post", "ig:createDraft", "ig:updateDraft", "ig:createFromSource", "ig:deletePost", "ig:warnings",
            "ig:generate", "ig:blankCaptions", "ig:chooseVariant", "ig:editCaption", "ig:doplnTexty", "ig:volneTerminy",
            "ig:planSetup", "ig:savePlanSetup", "ig:planPropose", "ig:planAccept", "ig:proposeOne", "ig:acceptOne", "ig:planSwap",
            "ig:produktFotky", "ig:pripravFotky", "ig:zProduktu", "ig:vytvorObrazky", "ig:obrazkyStav", "ig:obrazkyStrop", "ig:vyfot", "ig:naplanuj",
            "ig:video", "ig:videoSave", "ig:videoPick", "ig:videoPickAudio", "ig:videoProbe", "ig:videoUrl", "ig:videoSnimky",
            "ig:hlasStart", "ig:hlasStop", "ig:videoTranslate", "ig:videoRender", "ig:videoStop", "ig:videoFeed",
            "ig:videoExport", "ig:videoExportAll", "ig:videoNew", "ig:fonts", "ig:fontAdd", "ig:fontUrl",
            "ig:galerie", "ig:galeriePridej", "ig:galerieUprav", "ig:galerieObrazek", "ig:videoMix",
            "ig:stings", "ig:stingAdd", "ig:stingSave", "ig:stingRemove",
            "ads:telefon", "ads:decide",
            "invoices:setup", "invoices:saveSetup", "invoices:learn", "invoices:login", "invoices:since",
            "invoices:download", "invoices:zkusebni", "invoices:detail", "invoices:prefetch", "invoices:ready",
            "invoices:forget",
            "tisk:nastaveni", "tisk:ulozNastaveni", "tisk:tiskarny", "tisk:porty", "tisk:zkusebni", "tisk:bleHledej",
            "tisk:bleVyber", "tisk:historie", "tisk:znovu", "tisk:ukaz", "tisk:zkusebniArch", "tisk:nastavStart",
            "tisk:vyberTiskarnu", "tisk:zapomenTiskarnu", "tisk:zname",
            "dopravci:seznam", "dopravci:uloz", "dopravci:upgates", "dopravci:packeta", "logins:list", "logins:save",
            "baleni:stavy", "odeslani:plan", "ship:notes",
            "stitky:stav", "stitky:tiskni", "stitky:doZasobniku", "stitky:zasobnik", "stitky:zeZasobniku",
            "stitky:vyprazdni", "stitky:tiskniZasobnik", "stitky:ukaz", "stitky:dopravce",
            "packeta:setup", "packeta:saveSetup", "packeta:test", "packeta:packets", "packeta:create", "packeta:labels", "packeta:formats",
            "packeta:sendPrint", "ppl:setup", "ppl:saveSetup", "ppl:apiNastaveni",
            "ppl:apiUloz", "ppl:apiVyzkouset", "ppl:apiOdeslat",
            "balikovna:setup", "balikovna:saveSetup", "balikovna:fields", "balikovna:apiNastaveni",
            "balikovna:apiUloz", "balikovna:apiVyzkouset", "balikovna:apiOdeslat"
        ])

        // MARK: Záloha — stejná jako na Macu, včetně klíčů a všech tabulek

        register("config:export") { args in
            let passphrase = args.first as? String ?? ""
            let payload = try await Jadro.shared.call("config:exportData", [passphrase])
            guard JSONSerialization.isValidJSONObject(payload) else {
                throw BridgeError.message("Zálohu se nepodařilo sestavit.")
            }
            let data = try JSONSerialization.data(withJSONObject: payload)
            let day = String(Formats.iso().prefix(10))
            let file = Files.scratch.appendingPathComponent("quentino-app-zaloha-\(day).json")
            try data.write(to: file, options: .atomic)
            defer { try? FileManager.default.removeItem(at: file) }
            return await MediaPicker.exportFile(file)
        }
        register("config:import") { _ in
            guard let url = await MediaPicker.pickFile(types: [.json]) else { return NSNull() }
            guard let data = try? Data(contentsOf: url),
                  let parsed = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
                throw BridgeError.message("Soubor se nepodařilo přečíst — je to opravdu záloha Quentino App?")
            }
            // Zamčenou zálohu si odložíme a počkáme, až uživatel doplní heslo
            if parsed["encrypted"] as? Bool ?? false {
                await PendingImport.shared.hold(parsed)
                return ["needPassphrase": true]
            }
            await PendingImport.shared.clear()
            return ["message": try await Self.restore(parsed, "")]
        }
        register("config:importUnlock") { args in
            guard let data = await PendingImport.shared.take() else {
                throw BridgeError.message("Není co odemykat — vyber soubor se zálohou znovu.")
            }
            do {
                return ["message": try await Self.restore(data, args.first as? String ?? "")]
            } catch {
                // Překlep v hesle nesmí znamenat vybírat soubor znovu
                await PendingImport.shared.hold(data)
                throw error
            }
        }

        // MARK: Fotka z telefonu k produktu

        register("fotky:telefon") { args in
            let code = try Self.text(args.first).trimmingCharacters(in: .whitespacesAndNewlines)
            let library = (args.count > 1 ? args[1] as? String : nil) == "knihovna"
            let count = try await Self.savePhotos(code: code, fromLibrary: library)
            if count > 0 {
                await Task.detached(priority: .userInitiated) { _ = AppSync.sendPhotosNow() }.value
            }
            return ["pridano": count, "ceka": AppSync.waitingPhotos()] as [String: Any]
        }
        register("fotky:telefonStav") { _ in
            ["ceka": AppSync.waitingPhotos(), "sdileni": !AppSync.sharedPath().isEmpty] as [String: Any]
        }

        // MARK: Fotka k recenzi

        register("reviews:pridejFotku") { args in
            let library = (args.first as? String) == "knihovna"
            guard let image = try await Self.onePhoto(fromLibrary: library),
                  let photo = Fotak.jpeg(image, longest: 1600, quality: 0.85) else { return NSNull() }
            let file = Files.scratch.appendingPathComponent("recenze-\(UUID().uuidString).jpg")
            try photo.data.write(to: file)
            defer { try? FileManager.default.removeItem(at: file) }
            let address = try await Jadro.shared.call("reviews:nahrajFotku", [file.path])
            return ["image": address, "width": photo.width, "height": photo.height] as [String: Any]
        }
    }

    private static func restore(_ data: [String: Any], _ passphrase: String) async throws -> Any {
        let message = try await Jadro.shared.call("config:importData", [data, passphrase])
        Orders.resetShopDomains()
        Bridge.notify("folders:changed")
        Bridge.notify("ig:changed")
        // Ať se aplikace rozjede hned, ne až po dalším spuštění
        await MainActor.run { _ = Live.saveConfig([:]) }
        Task {
            await Push.sendToken()
            _ = await OrderFeed.refreshDue(force: true)
            _ = try? await Products.refresh()
            await Widgets.refresh()
            Bridge.notify("orders:changed")
        }
        return message
    }

    private static func onePhoto(fromLibrary: Bool) async throws -> UIImage? {
        if !fromLibrary { return try await Fotak.take() }
        guard let path = await MediaPicker.pickImage() else { return nil }
        defer { try? FileManager.default.removeItem(atPath: path) }
        return UIImage(contentsOfFile: path)
    }

    /// Uloží snímky do fronty. Do sdílené složky je odnese `AppSync`.
    private static func savePhotos(code: String, fromLibrary: Bool) async throws -> Int {
        var images: [Data] = []
        if fromLibrary {
            for path in await MediaPicker.pickMedia(limit: 20) {
                if !IgMedia.isVideo(path), let data = FileManager.default.contents(atPath: path) { images.append(data) }
                try? FileManager.default.removeItem(atPath: path)
            }
        } else if let shot = try await Fotak.take(), let photo = Fotak.jpeg(shot, longest: 6000, quality: 0.93) {
            images.append(photo.data)
        }
        // Stejné čištění jména jako `slozkaKodu` v src/main/fotky
        let safe = code.replacingOccurrences(of: "[\\\\/:*?\"<>|]+", with: "_", options: .regularExpression)
        guard !safe.isEmpty, !safe.hasPrefix(".") else { throw BridgeError.message("Neplatný kód produktu.") }
        let folder = AppSync.photoQueue.appendingPathComponent(safe, isDirectory: true)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let stamp = Int(Date().timeIntervalSince1970)
        for (index, data) in images.enumerated() {
            let isPng = data.first == 0x89
            let name = "telefon-\(stamp)-\(index + 1).\(isPng ? "png" : "jpg")"
            try data.write(to: folder.appendingPathComponent(name), options: .atomic)
        }
        return images.count
    }
}
