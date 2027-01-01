import CoreBluetooth
import Foundation

/**
 Termotiskárna štítků připojená přes Bluetooth.

 Data jsou hotové příkazy TSPL z `src/shared/tisk.ts` — stejné, jaké posílá
 Mac. Tady se jen najde tiskárna a pošlou se po malých kouscích: má malou
 paměť a víc naráz by ztratila.
 */
@MainActor
final class TiskBluetooth: NSObject {
    static let shared = TiskBluetooth()

    private var central: CBCentralManager?
    private var found: [UUID: CBPeripheral] = [:]
    private var names: [UUID: String] = [:]
    private var chosen: UUID?
    private var cancelled = false
    private var peripheral: CBPeripheral?
    private var output: CBCharacteristic?
    private var services: [String] = []
    private var failure: String?
    private var written = 0

    // MARK: - Pro jádro

    /// Hledá, dokud si člověk nevybere. Průběžný seznam jde do rozhraní.
    func search(_ known: [String]) async throws -> Any? {
        services = known.map { CBUUID(string: $0).uuidString }
        try await ready()
        found = [:]
        names = [:]
        chosen = nil
        cancelled = false
        central?.scanForPeripherals(withServices: nil)
        defer { central?.stopScan() }
        let picked = await wait(seconds: 90) { self.chosen != nil || self.cancelled }
        guard picked, !cancelled, let id = chosen, let device = found[id] else { return nil }
        central?.stopScan()
        try await connect(device)
        defer { central?.cancelPeripheralConnection(device) }
        return ["id": id.uuidString, "nazev": names[id] ?? device.name ?? "",
                "sluzba": output?.service?.uuid.uuidString ?? ""]
    }

    /// Prázdné = zrušit hledání.
    func choose(_ id: String) {
        if let uuid = UUID(uuidString: id) { chosen = uuid } else { cancelled = true }
    }

    func send(_ jobs: [String], to target: [String: Any]) async throws -> Any? {
        services = (target["sluzby"] as? [String] ?? []).map { CBUUID(string: $0).uuidString }
        try await ready()
        if peripheral?.state != .connected || output == nil {
            try await connect(try await find(target["id"] as? String ?? "", target["nazev"] as? String ?? ""))
        }
        // Po tisku se tiskárna uvolní — tiskne na ni i Mac a víc zařízení naráz neumí
        defer {
            if let device = peripheral { central?.cancelPeripheralConnection(device) }
            output = nil
        }
        for job in jobs {
            guard let data = Data(base64Encoded: job) else { continue }
            try await write(data)
            try? await Task.sleep(nanoseconds: 300_000_000)
        }
        // Poslední kousky musí z telefonu stihnout odejít
        try? await Task.sleep(nanoseconds: 1_200_000_000)
        return jobs.count
    }

    // MARK: - Spojení

    /// Zapne Bluetooth (napoprvé se systém zeptá na povolení).
    private func ready() async throws {
        if central == nil { central = CBCentralManager(delegate: self, queue: .main) }
        // Na odpověď o povolení se čeká — dialog systému má člověk na obrazovce
        _ = await wait(seconds: 40) { self.central?.state != .unknown && self.central?.state != .resetting }
        switch central?.state {
        case .poweredOn: return
        case .unauthorized: throw BridgeError.message("Aplikace nemá povolené Bluetooth. Zapni ho v Nastavení iPhonu → Quentino App.")
        case .poweredOff: throw BridgeError.message("Bluetooth je vypnuté.")
        default: throw BridgeError.message("Bluetooth teď nejde použít.")
        }
    }

    private func find(_ id: String, _ name: String) async throws -> CBPeripheral {
        if let uuid = UUID(uuidString: id), let known = central?.retrievePeripherals(withIdentifiers: [uuid]).first {
            return known
        }
        // Nastavení převzaté z Macu zná jen jméno
        guard !name.isEmpty else { throw BridgeError.message("Bluetooth tiskárna není vybraná (Nastavení → Tisk).") }
        found = [:]
        names = [:]
        central?.scanForPeripherals(withServices: nil)
        defer { central?.stopScan() }
        _ = await wait(seconds: 15) { self.names.contains { $0.value == name } }
        guard let match = names.first(where: { $0.value == name }), let device = found[match.key] else {
            throw BridgeError.message("Tiskárna \(name) není v dosahu. Je zapnutá a nepoužívá ji zrovna jiné zařízení?")
        }
        return device
    }

    private func connect(_ device: CBPeripheral) async throws {
        if let old = peripheral, old !== device { central?.cancelPeripheralConnection(old) }
        peripheral = device
        output = nil
        failure = nil
        device.delegate = self
        central?.connect(device)
        let ok = await wait(seconds: 15) { self.output != nil || self.failure != nil }
        if ok, output != nil { return }
        central?.cancelPeripheralConnection(device)
        peripheral = nil
        throw BridgeError.message(failure ?? "S tiskárnou se nepodařilo spojit.")
    }

    private func write(_ data: Data) async throws {
        guard let device = peripheral, let target = output else {
            throw BridgeError.message("Spojení s tiskárnou se přerušilo.")
        }
        let quick = target.properties.contains(.writeWithoutResponse)
        let type: CBCharacteristicWriteType = quick ? .withoutResponse : .withResponse
        let size = max(20, min(180, device.maximumWriteValueLength(for: type)))
        var offset = 0
        var pieces = 0
        while offset < data.count {
            let end = min(data.count, offset + size)
            if quick {
                guard await wait(seconds: 10, { device.state != .connected || device.canSendWriteWithoutResponse }),
                      device.state == .connected else {
                    throw BridgeError.message("Tiskárna přestala odpovídat.")
                }
                device.writeValue(data.subdata(in: offset..<end), for: target, type: type)
                pieces += 1
                if pieces % 20 == 0 { try? await Task.sleep(nanoseconds: 15_000_000) }
            } else {
                let before = written
                failure = nil
                device.writeValue(data.subdata(in: offset..<end), for: target, type: type)
                guard await wait(seconds: 10, { self.written > before || self.failure != nil }), failure == nil else {
                    throw BridgeError.message(failure ?? "Tiskárna přestala odpovídat.")
                }
            }
            offset = end
        }
    }

    /// Čeká na splnění podmínky; `false` = nedočkal se.
    private func wait(seconds: Double, _ condition: @MainActor () -> Bool) async -> Bool {
        let end = Date().addingTimeInterval(seconds)
        while Date() < end {
            if condition() { return true }
            try? await Task.sleep(nanoseconds: 4_000_000)
        }
        return condition()
    }

    fileprivate func seen(_ device: CBPeripheral, _ name: String?) {
        guard let name = name ?? device.name, !name.isEmpty else { return }
        let isNew = names[device.identifier] != name
        found[device.identifier] = device
        names[device.identifier] = name
        guard isNew else { return }
        let list = names.map { ["id": $0.key.uuidString, "nazev": $0.value] }
            .sorted { ($0["nazev"] ?? "") < ($1["nazev"] ?? "") }
        Bridge.notify("tisk:bleZarizeni", ["zarizeni": list])
    }

    fileprivate func failed(_ text: String) { failure = text }

    /// Služby jsou přečtené: známé služby tiskáren mají přednost před ostatními.
    fileprivate func inspect(_ device: CBPeripheral) {
        let all = device.services ?? []
        guard output == nil, all.allSatisfy({ $0.characteristics != nil }) else { return }
        let sorted = all.filter { services.contains($0.uuid.uuidString) } + all.filter { !services.contains($0.uuid.uuidString) }
        for service in sorted {
            let items = service.characteristics ?? []
            if let best = items.first(where: { $0.properties.contains(.writeWithoutResponse) })
                ?? items.first(where: { $0.properties.contains(.write) }) {
                output = best
                return
            }
        }
        failure = "Zařízení nemá službu, přes kterou jde tisknout."
    }
}

extension TiskBluetooth: CBCentralManagerDelegate, CBPeripheralDelegate {
    nonisolated func centralManagerDidUpdateState(_ central: CBCentralManager) { }

    nonisolated func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral,
                                    advertisementData: [String: Any], rssi RSSI: NSNumber) {
        let name = advertisementData[CBAdvertisementDataLocalNameKey] as? String
        MainActor.assumeIsolated { seen(peripheral, name) }
    }

    nonisolated func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        peripheral.discoverServices(nil)
    }

    nonisolated func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        let text = error?.localizedDescription ?? "Tiskárna spojení odmítla."
        MainActor.assumeIsolated { failed(text) }
    }

    nonisolated func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        let services = peripheral.services ?? []
        if services.isEmpty {
            MainActor.assumeIsolated { failed("Zařízení nemá žádnou službu pro tisk.") }
        }
        for service in services { peripheral.discoverCharacteristics(nil, for: service) }
    }

    nonisolated func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        MainActor.assumeIsolated { inspect(peripheral) }
    }

    nonisolated func peripheral(_ peripheral: CBPeripheral, didWriteValueFor characteristic: CBCharacteristic, error: Error?) {
        let text = error?.localizedDescription
        MainActor.assumeIsolated { if let text { failed(text) } else { acknowledged() } }
    }

    private func acknowledged() { written += 1 }
}
