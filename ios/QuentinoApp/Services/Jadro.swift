import CryptoKit
import Foundation
import JavaScriptCore
import Security
import UIKit

/**
 Společné jádro — kód z Macu spuštěný na telefonu.

 `Resources/jadro.js` vzniká ze stejných souborů, které běží na počítači
 (`src/telefon/jadro.ts`, sestavuje `scripts/telefon-bundle.mjs`). Tady je
 jen to, co JavaScript sám nemá: databáze, klíčenka, soubory, šifry, síť
 a okno administrace. Každá funkce je krátká a všechna rozhodnutí zůstávají
 v kódu, který se zkouší na počítači (`tools/telefon-test.cjs`).

 Jádro běží na vlastní frontě: jeden kus po druhém a mimo hlavní vlákno,
 takže obnovení velké zálohy nezamrazí obrazovku.
 */
final class Jadro {
    static let shared = Jadro()

    private let queue = DispatchQueue(label: "cz.quentino.jadro", qos: .userInitiated)
    private var context: JSContext?
    private var counter = 0
    private var waiting: [Int: (Result<Any, Error>) -> Void] = [:]
    private var failure = ""

    // MARK: - Volání

    /// Zavolá kanál jádra; výsledek je hodnota, kterou jde rovnou poslat rozhraní.
    func call(_ channel: String, _ args: [Any] = []) async throws -> Any {
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Any, Error>) in
            queue.async { self.start(channel, args) { continuation.resume(with: $0) } }
        }
    }

    /**
     Totéž pro synchronizaci, která běží na pozadí a není `async`.

     Jen pro kanály, které odpoví hned (nečekají na síť ani na okno). Strop je
     pojistka, aby zaseknuté jádro nedrželo celou synchronizaci.
     */
    func callNow(_ channel: String, _ args: [Any] = [], limit: TimeInterval = 60) throws -> Any {
        let done = DispatchSemaphore(value: 0)
        let box = Box()
        queue.async {
            self.start(channel, args) { value in
                box.result = value
                done.signal()
            }
        }
        guard done.wait(timeout: .now() + limit) == .success else {
            throw BridgeError.message("Jádro aplikace neodpovědělo včas.")
        }
        return try box.result?.get() ?? NSNull()
    }

    private final class Box { var result: Result<Any, Error>? }

    private func start(_ channel: String, _ args: [Any], _ finish: @escaping (Result<Any, Error>) -> Void) {
        guard let context = ready() else {
            finish(.failure(BridgeError.message(failure)))
            return
        }
        guard JSONSerialization.isValidJSONObject(args),
              let data = try? JSONSerialization.data(withJSONObject: args) else {
            finish(.failure(BridgeError.message("Neplatné zadání (\(channel)).")))
            return
        }
        counter += 1
        waiting[counter] = finish
        let text = String(decoding: data, as: UTF8.self)
        _ = context.objectForKeyedSubscript("__zavolej")?.call(withArguments: [counter, channel, text])
    }

    // MARK: - Spuštění

    private func ready() -> JSContext? {
        if let context { return context }
        guard failure.isEmpty else { return nil }
        guard let url = Bundle.main.url(forResource: "jadro", withExtension: "js"),
              let code = try? String(contentsOf: url, encoding: .utf8),
              let fresh = JSContext() else {
            failure = "V aplikaci chybí společné jádro (jadro.js)."
            return nil
        }
        fresh.exceptionHandler = { [weak self] _, value in
            let text = value?.toString() ?? "neznámá chyba"
            NSLog("[jádro] %@", text)
            self?.lastException = text
        }
        install(in: fresh)
        fresh.evaluateScript(code, withSourceURL: url)
        guard let entry = fresh.objectForKeyedSubscript("__zavolej"), !entry.isUndefined else {
            failure = "Společné jádro se nespustilo: \(lastException)"
            return nil
        }
        context = fresh
        return fresh
    }

    private var lastException = ""

    /// Odpověď ve tvaru, který čeká `rozbal` v `src/telefon/most.ts`.
    private static func answer(_ body: () throws -> Any?) -> String {
        do {
            return json(["data": try body() ?? NSNull()])
        } catch {
            return json(["chyba": error.readableMessage])
        }
    }

    private static func json(_ value: [String: Any]) -> String {
        guard JSONSerialization.isValidJSONObject(value),
              let data = try? JSONSerialization.data(withJSONObject: value) else {
            return "{\"chyba\":\"Odpověď se nepodařilo zapsat.\"}"
        }
        return String(decoding: data, as: UTF8.self)
    }

    private static func object(_ text: String) -> [String: Any] {
        ((try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? [String: Any]) ?? [:]
    }

    private static func array(_ text: String) -> [Any] {
        ((try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? [Any]) ?? []
    }

    // MARK: - Co jádro dostane od telefonu

    private func install(in context: JSContext) {
        guard let host = JSValue(newObjectIn: context) else { return }
        // Blok se předává jako objekt; obyčejné `Any` by ho zabalilo a JavaScript by ho nezavolal
        func add(_ name: String, _ block: AnyObject) {
            host.setObject(block, forKeyedSubscript: name as NSString)
        }

        let sqlAll: @convention(block) (String, String) -> String = { sql, params in
            Jadro.answer { try SQLite.shared.query(sql, Jadro.array(params).map { SQLite.Value.of($0) }) }
        }
        add("sqlAll", unsafeBitCast(sqlAll, to: AnyObject.self))
        let sqlRun: @convention(block) (String, String) -> String = { sql, params in
            Jadro.answer {
                let result = try SQLite.shared.run(sql, Jadro.array(params).map { SQLite.Value.of($0) })
                return ["changes": result.changes, "lastId": Int(result.lastId)]
            }
        }
        add("sqlRun", unsafeBitCast(sqlRun, to: AnyObject.self))
        let sqlExec: @convention(block) (String) -> Bool = { SQLite.shared.exec($0) }
        add("sqlExec", unsafeBitCast(sqlExec, to: AnyObject.self))

        let secretGet: @convention(block) (String) -> String = { Secrets.get($0) ?? "" }
        add("tajneCti", unsafeBitCast(secretGet, to: AnyObject.self))
        let secretSet: @convention(block) (String, String) -> Void = { Secrets.set($0, $1) }
        add("tajneUloz", unsafeBitCast(secretSet, to: AnyObject.self))
        let secretKeys: @convention(block) () -> String = {
            guard let data = try? JSONSerialization.data(withJSONObject: Secrets.keys()) else { return "[]" }
            return String(decoding: data, as: UTF8.self)
        }
        add("tajneKlice", unsafeBitCast(secretKeys, to: AnyObject.self))

        let file: @convention(block) (String, String, String) -> String = { action, path, data in
            Jadro.answer { try Jadro.file(action, path, data) }
        }
        add("soubor", unsafeBitCast(file, to: AnyObject.self))
        let folder: @convention(block) () -> String = { AppSync.sharedPath() }
        add("slozka", unsafeBitCast(folder, to: AnyObject.self))
        let cipher: @convention(block) (String, String) -> String = { action, input in
            Jadro.answer { try Jadro.cipher(action, Jadro.object(input)) }
        }
        add("sifra", unsafeBitCast(cipher, to: AnyObject.self))
        let device: @convention(block) () -> String = {
            let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            return Jadro.json([
                "id": Device.id(), "nazev": Device.name(),
                "data": support.appendingPathComponent("Quentino").path,
                "docasne": Files.scratch.path,
                "verze": Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? ""
            ])
        }
        add("zarizeni", unsafeBitCast(device, to: AnyObject.self))

        let event: @convention(block) (String, String) -> Void = { channel, payload in
            Bridge.notify(channel, Jadro.object(payload))
        }
        add("udalost", unsafeBitCast(event, to: AnyObject.self))
        let log: @convention(block) (String) -> Void = { NSLog("[jádro] %@", $0) }
        add("zapis", unsafeBitCast(log, to: AnyObject.self))

        let timer: @convention(block) (Int, Double) -> Void = { [weak self] id, delay in
            guard let self else { return }
            self.queue.asyncAfter(deadline: .now() + .milliseconds(Int(min(max(delay, 0), 86_400_000)))) {
                _ = self.context?.objectForKeyedSubscript("__casovac")?.call(withArguments: [id])
            }
        }
        add("casovac", unsafeBitCast(timer, to: AnyObject.self))
        let call: @convention(block) (Int, String, String) -> Void = { [weak self] id, what, args in
            self?.run(id, what, Jadro.array(args))
        }
        add("volej", unsafeBitCast(call, to: AnyObject.self))
        let result: @convention(block) (Int, String) -> Void = { [weak self] id, text in
            self?.finished(id, text)
        }
        add("vysledek", unsafeBitCast(result, to: AnyObject.self))

        context.setObject(host, forKeyedSubscript: "host" as NSString)
    }

    private func finished(_ id: Int, _ text: String) {
        guard let finish = waiting.removeValue(forKey: id) else { return }
        let answer = Jadro.object(text)
        if let error = answer["chyba"] as? String {
            finish(.failure(BridgeError.message(error)))
        } else {
            finish(.success(answer["data"] ?? NSNull()))
        }
    }

    // MARK: - Dlouhé práce

    private func run(_ id: Int, _ what: String, _ args: [Any]) {
        Task.detached(priority: .userInitiated) { [weak self] in
            var text: String
            do {
                let value = try await Jadro.work(what, args) { part in
                    self?.piece(id, Jadro.json(["data": part]))
                }
                text = Jadro.json(["data": value ?? NSNull()])
            } catch {
                text = Jadro.json(["chyba": error.readableMessage])
            }
            self?.reply(id, text)
        }
    }

    private func reply(_ id: Int, _ text: String) {
        queue.async {
            _ = self.context?.objectForKeyedSubscript("__hotovo")?.call(withArguments: [id, text])
        }
    }

    /// Část odpovědi, na kterou jádro čeká průběžně (`cekejPrubezne`).
    private func piece(_ id: Int, _ text: String) {
        queue.async {
            _ = self.context?.objectForKeyedSubscript("__kousek")?.call(withArguments: [id, text])
        }
    }

    /// Zpráva od okna administrace: načteno, zavřeno…
    func window(_ id: Int, _ event: String, _ url: String) {
        queue.async {
            _ = self.context?.objectForKeyedSubscript("__okno")?.call(withArguments: [id, event, url])
        }
    }

    private static func text(_ args: [Any], _ index: Int) -> String {
        index < args.count ? (args[index] as? String ?? "") : ""
    }

    private static func number(_ args: [Any], _ index: Int) -> Int {
        index < args.count ? ((args[index] as? NSNumber)?.intValue ?? 0) : 0
    }

    private static func work(_ what: String, _ args: [Any], piece: @escaping (Any) -> Void) async throws -> Any? {
        switch what {
        case "fetch":
            return try await fetch(args.first as? [String: Any] ?? [:])
        case "ai":
            return try await AI.ask(model: text(args, 0), system: text(args, 1), user: text(args, 2),
                                    maxTokens: max(256, number(args, 3)))
        case "aiProud":
            let messages = args.count > 2 ? (args[2] as? [[String: Any]] ?? []) : []
            let answer = try await AI.stream(model: text(args, 0), system: text(args, 1), messages: messages,
                                             maxTokens: max(256, number(args, 3))) { piece($0) }
            return ["text": answer.text, "stop": answer.stop]
        case "aiVytvor":
            return try await AI.create(args.first as? [String: Any] ?? [:])
        case "fotkyVyber":
            return try await Fotak.photos(fromLibrary: text(args, 0) == "knihovna")
        case "obrazUprav":
            return try Fotak.convert(args.first as? [String: Any] ?? [:])
        case "videoVyber":
            return try await pickVideos(camera: text(args, 0) == "kamera", limit: max(1, number(args, 1)))
        case "zvukVyber":
            guard let file = await MediaPicker.pickCopy(types: [.audio, .movie], into: "ig-media") else { return NSNull() }
            return try await VideoStrih.describe(file)
        case "pismoVyber":
            return await MediaPicker.pickCopy(types: [.font], into: "pisma") ?? ""
        case "pisma":
            return await MainActor.run { UIFont.familyNames.sorted() }
        case "videoPopis":
            return try await VideoStrih.describe(text(args, 0))
        case "videoSnimky":
            let times = args.count > 1 ? (args[1] as? [NSNumber] ?? []) : []
            return try await VideoStrih.frames(text(args, 0), at: times.map { $0.doubleValue }, width: CGFloat(max(40, number(args, 2))))
        case "videoVykresli":
            try await VideoStrih.render(args.first as? [String: Any] ?? [:], to: text(args, 1)) { piece($0) }
            return true
        case "videoZvuk":
            return try await VideoStrih.mixdown(args.first as? [String: Any] ?? [:], to: text(args, 1))
        case "pngVyber":
            return await MediaPicker.pickCopy(types: [.png], into: "ig-media") ?? ""
        case "videoStop":
            VideoStrih.stop()
            return true
        case "videoUloz":
            return try await Files.shareCopies(args.first as? [[String: Any]] ?? [])
        case "hlasStart":
            try await Mikrofon.start()
            return true
        case "hlasStop":
            guard let file = await Mikrofon.stop() else { return NSNull() }
            return try await VideoStrih.describe(file)
        case "objednavka":
            let live = args.count > 1 ? (args[1] as? Bool ?? true) : true
            return await Orders.card(dbId: number(args, 0), withLive: live)
        case "feed":
            return ["orders": try await OrderFeed.refresh(id: text(args, 0))]
        case "zasilka":
            let carrier = text(args, 0)
            let plain = await OrderTrack.readShipmentStatus(
                carrierId: carrier, code: text(args, 1), url: text(args, 2), force: true)
            if let plain { return plain }
            return await OrderTrack.readShipmentStatus(
                carrierId: carrier, code: text(args, 1), url: text(args, 2), useRenderer: true, force: true)
        case "stranka":
            return await HeadlessPage.run(url: text(args, 0), script: text(args, 1),
                                          limit: Double(max(5000, number(args, 2))) / 1000)
        case "poukazPdf":
            return try await VoucherPdf.create(spec: args.first as? [String: Any] ?? [:])
        case "poukazySync":
            AppSync.syncVouchersNow()
            return true
        case "poukazyBrzy":
            AppSync.pushVouchersSoon()
            return true
        case "otevri":
            let address = text(args, 0)
            await MainActor.run {
                if let url = URL(string: address) { UIApplication.shared.open(url) }
            }
            return true
        case "vykresli":
            return try await Bridge.render(text(args, 0), text(args, 1))
        case "vyberTiskarnu":
            return try await Tisk.shared.pickPrinter()
        case "tiskPdf":
            return try await Tisk.shared.printPdf(args.first as? [String: Any] ?? [:])
        case "sdilejPdf":
            return try await Tisk.shared.share(args.first as? [String: Any] ?? [:])
        case "stahniOknem":
            return try await Stahovani.shared.fetch(text(args, 0))
        case "bleHledej":
            return try await TiskBluetooth.shared.search(args.first as? [String] ?? [])
        case "bleVyber":
            await TiskBluetooth.shared.choose(text(args, 0))
            return true
        case "bleTiskni":
            let target = args.first as? [String: Any] ?? [:]
            let jobs = args.count > 1 ? (args[1] as? [String] ?? []) : []
            return try await TiskBluetooth.shared.send(jobs, to: target)
        case "okno":
            let options = args.count > 2 ? (args[2] as? [String: Any] ?? [:]) : [:]
            return try await Okna.shared.work(number(args, 0), text(args, 1), options)
        default:
            throw BridgeError.message("Tohle telefon neumí (\(what)).")
        }
    }

    private static func pickVideos(camera: Bool, limit: Int) async throws -> [[String: Any]] {
        let paths = camera ? [try await Fotak.film()].compactMap { $0 } : await MediaPicker.pickVideos(limit: limit)
        var out: [[String: Any]] = []
        for path in paths { out.append(try await VideoStrih.describe(path)) }
        return out
    }

    // MARK: - Síť

    /// Nechá přesměrování na volajícím, když si o to řekne.
    private final class NoRedirect: NSObject, URLSessionTaskDelegate {
        func urlSession(_ session: URLSession, task: URLSessionTask,
                        willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                        completionHandler: @escaping (URLRequest?) -> Void) {
            completionHandler(nil)
        }
    }

    private static func fetch(_ input: [String: Any]) async throws -> Any {
        guard let url = URL(string: input["url"] as? String ?? "") else {
            throw BridgeError.message("Neplatná adresa.")
        }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 90)
        request.httpMethod = input["metoda"] as? String ?? "GET"
        for (key, value) in input["hlavicky"] as? [String: String] ?? [:] {
            request.setValue(value, forHTTPHeaderField: key)
        }
        if let body = input["telo"] as? String { request.httpBody = Data(base64Encoded: body) }

        if let wait = input["cekat"] as? Double, wait > 0 { request.timeoutInterval = wait / 1000 }

        let follow = input["presmerovat"] as? Bool ?? true
        let (data, response) = try await URLSession.shared.data(for: request, delegate: follow ? nil : NoRedirect())
        let http = response as? HTTPURLResponse
        var headers: [String: String] = [:]
        for (key, value) in http?.allHeaderFields ?? [:] {
            headers[String(describing: key).lowercased()] = String(describing: value)
        }
        let out: [String: Any] = [
            "status": http?.statusCode ?? 0, "hlavicky": headers,
            "telo": data.base64EncodedString(), "url": response.url?.absoluteString ?? url.absoluteString
        ]
        return out
    }

    // MARK: - Soubory

    private static func file(_ action: String, _ rawPath: String, _ data: String) throws -> Any? {
        let manager = FileManager.default
        // Po aktualizaci má aplikace jinou složku; uložená cesta se dohledá
        let path = manager.fileExists(atPath: rawPath) ? rawPath : (Files.resolve(rawPath) ?? rawPath)
        let url = URL(fileURLWithPath: path)
        switch action {
        case "je":
            return manager.fileExists(atPath: path)
        case "cti":
            return try Data(contentsOf: url).base64EncodedString()
        case "pis":
            let target = URL(fileURLWithPath: rawPath)
            try? manager.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
            try (Data(base64Encoded: data) ?? Data()).write(to: target, options: .atomic)
            return true
        case "slozka":
            try manager.createDirectory(at: URL(fileURLWithPath: rawPath), withIntermediateDirectories: true)
            return true
        case "vypis":
            return try listing(url)
        case "smaz":
            try manager.removeItem(at: url)
            return true
        case "presun":
            let target = URL(fileURLWithPath: data)
            if manager.fileExists(atPath: target.path) { try manager.removeItem(at: target) }
            try manager.moveItem(at: url, to: target)
            return true
        case "kopie":
            let target = URL(fileURLWithPath: data)
            if manager.fileExists(atPath: target.path) { try manager.removeItem(at: target) }
            try manager.copyItem(at: url, to: target)
            return true
        case "stav":
            let info = try manager.attributesOfItem(atPath: path)
            let out: [String: Any] = [
                "velikost": (info[.size] as? NSNumber)?.intValue ?? 0,
                "zmeneno": ((info[.modificationDate] as? Date)?.timeIntervalSince1970 ?? 0) * 1000,
                "slozka": (info[.type] as? FileAttributeType) == .typeDirectory
            ]
            return out
        default:
            throw BridgeError.message("Neznámá práce se souborem (\(action)).")
        }
    }

    /**
     Obsah složky. Soubor, který iCloud ještě nestáhl, má na disku jen
     zástupce `.jméno.icloud` — řekne se o něj a ve výpisu bude příště.
     */
    private static func listing(_ url: URL) throws -> [String] {
        let manager = FileManager.default
        var out: [String] = []
        for name in try manager.contentsOfDirectory(atPath: url.path) {
            if name.hasPrefix("."), name.hasSuffix(".icloud") {
                let real = String(name.dropFirst().dropLast(7))
                try? manager.startDownloadingUbiquitousItem(at: url.appendingPathComponent(real))
                continue
            }
            out.append(name)
        }
        return out
    }

    // MARK: - Šifry

    private static func bytes(_ value: Any?) -> Data {
        Data(base64Encoded: value as? String ?? "") ?? Data()
    }

    /// Podpis RSA-SHA256 klíčem servisního účtu Google (PKCS#1).
    private static func sign(_ data: Data, key: Data) throws -> Data {
        let attributes: [String: Any] = [
            kSecAttrKeyType as String: kSecAttrKeyTypeRSA,
            kSecAttrKeyClass as String: kSecAttrKeyClassPrivate
        ]
        var failure: Unmanaged<CFError>?
        guard let secret = SecKeyCreateWithData(key as CFData, attributes as CFDictionary, &failure),
              let signature = SecKeyCreateSignature(secret, .rsaSignatureMessagePKCS1v15SHA256, data as CFData, &failure) else {
            throw BridgeError.message("Klíč servisního účtu Google nejde použít.")
        }
        return signature as Data
    }

    private static func cipher(_ action: String, _ input: [String: Any]) throws -> Any? {
        let data = bytes(input["data"])
        switch action {
        case "otisk":
            return try digest(input["alg"] as? String ?? "", data, input["klic"] == nil ? nil : bytes(input["klic"]))
                .base64EncodedString()
        case "podpis":
            return try sign(data, key: bytes(input["klic"])).base64EncodedString()
        case "nahoda":
            var out = [UInt8](repeating: 0, count: max(1, (input["n"] as? NSNumber)?.intValue ?? 16))
            guard SecRandomCopyBytes(kSecRandomDefault, out.count, &out) == errSecSuccess else {
                throw BridgeError.message("Telefon nevydal náhodná čísla.")
            }
            return Data(out).base64EncodedString()
        case "scrypt":
            let key = Scrypt.derive(password: input["heslo"] as? String ?? "", salt: [UInt8](bytes(input["sul"])))
            return Data(key).base64EncodedString()
        case "zamkni":
            let nonce = try AES.GCM.Nonce(data: bytes(input["iv"]))
            let box = try AES.GCM.seal(data, using: SymmetricKey(data: bytes(input["klic"])), nonce: nonce)
            return ["data": box.ciphertext.base64EncodedString(), "znacka": box.tag.base64EncodedString()]
        case "odemkni":
            let nonce = try AES.GCM.Nonce(data: bytes(input["iv"]))
            let box = try AES.GCM.SealedBox(nonce: nonce, ciphertext: data, tag: bytes(input["znacka"]))
            let plain = try AES.GCM.open(box, using: SymmetricKey(data: bytes(input["klic"])))
            return ["data": plain.base64EncodedString()]
        default:
            throw BridgeError.message("Neznámá šifra (\(action)).")
        }
    }

    private static func digest(_ name: String, _ data: Data, _ key: Data?) throws -> Data {
        let secret = key.map { SymmetricKey(data: $0) }
        switch name.lowercased() {
        case "sha256":
            if let secret { return Data(HMAC<SHA256>.authenticationCode(for: data, using: secret)) }
            return Data(SHA256.hash(data: data))
        case "sha1":
            if let secret { return Data(HMAC<Insecure.SHA1>.authenticationCode(for: data, using: secret)) }
            return Data(Insecure.SHA1.hash(data: data))
        case "md5":
            return Data(Insecure.MD5.hash(data: data))
        default:
            throw BridgeError.message("Otisk \(name) telefon neumí.")
        }
    }
}
