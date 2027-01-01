import UIKit

/**
 Tisk PDF na tiskárnu v síti (AirPrint) a nabídka sdílení.

 Co se tiskne, v jakém rozměru a na který arch, rozhoduje společné jádro
 (`src/main/tisk.ts`, `invoices.ts`). Tady se hotové PDF jen pošle dál:
 na zapamatovanou tiskárnu rovnou, jinak přes systémový tiskový dialog.
 */
@MainActor
final class Tisk: NSObject, UIPrintInteractionControllerDelegate {
    static let shared = Tisk()

    /// Rozměr stránky právě tištěného PDF — podle něj se vybere papír.
    private var pageSize = CGSize(width: 595, height: 842)

    private var picker: UIPrinterPickerController?

    // MARK: - Výběr tiskárny

    /// Systémový výběr. Vrací adresu a jméno, nebo nic, když ho člověk zavře.
    func pickPrinter() async throws -> Any? {
        guard let host = MediaPicker.topViewController() else {
            throw BridgeError.message("Výběr tiskárny nejde otevřít.")
        }
        let picker = UIPrinterPickerController(initiallySelectedPrinter: nil)
        self.picker = picker
        defer { self.picker = nil }
        return try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Any?, Error>) in
            let done: UIPrinterPickerController.CompletionHandler = { controller, selected, error in
                if let error { return continuation.resume(throwing: error) }
                guard selected, let printer = controller.selectedPrinter else {
                    return continuation.resume(returning: nil)
                }
                continuation.resume(returning: ["url": printer.url.absoluteString, "nazev": printer.displayName])
            }
            let shown: Bool
            if host.traitCollection.userInterfaceIdiom == .pad {
                shown = picker.present(from: Tisk.anchor(host), in: host.view, animated: true, completionHandler: done)
            } else {
                shown = picker.present(animated: true, completionHandler: done)
            }
            if !shown { continuation.resume(throwing: BridgeError.message("Výběr tiskárny nejde otevřít.")) }
        }
    }

    // MARK: - Tisk

    /// Vrací `false`, když člověk tisk v dialogu zrušil.
    func printPdf(_ options: [String: Any]) async throws -> Any? {
        guard let data = Data(base64Encoded: options["pdf"] as? String ?? ""),
              UIPrintInteractionController.canPrint(data) else {
            throw BridgeError.message("Tohle PDF telefon neumí vytisknout.")
        }
        let copies = max(1, min(20, (options["kopie"] as? NSNumber)?.intValue ?? 1))
        let address = options["tiskarna"] as? String ?? ""

        let info = UIPrintInfo.printInfo()
        info.jobName = options["nazev"] as? String ?? "Quentino"
        info.outputType = .general
        info.duplex = (options["oboustranne"] as? Bool ?? false) ? .longEdge : .none

        let controller = UIPrintInteractionController.shared
        controller.printInfo = info
        controller.delegate = self
        // Kopie jako víc dokumentů v jedné úloze — bez dialogu se počet jinak zadat nedá
        controller.printingItem = nil
        controller.printingItems = Array(repeating: data, count: copies)
        pageSize = Tisk.firstPage(data)

        guard !address.isEmpty else { return try await showDialog(controller) }
        guard let url = URL(string: address) else { throw BridgeError.message("Neplatná adresa tiskárny.") }
        let printer = UIPrinter(url: url)
        // Bez ověření by úloha na vypnutou tiskárnu čekala a tvářila se vytištěně
        let reachable = await withCheckedContinuation { (continuation: CheckedContinuation<Bool, Never>) in
            printer.contactPrinter { continuation.resume(returning: $0) }
        }
        guard reachable else {
            throw BridgeError.message("Tiskárna neodpovídá. Je zapnutá a na stejné Wi-Fi jako telefon?")
        }
        return try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Any?, Error>) in
            let started = controller.print(to: printer) { _, completed, error in
                if let error { continuation.resume(throwing: error) } else { continuation.resume(returning: completed) }
            }
            if !started { continuation.resume(throwing: BridgeError.message("Tisk se nepodařilo spustit.")) }
        }
    }

    private func showDialog(_ controller: UIPrintInteractionController) async throws -> Any? {
        guard let host = MediaPicker.topViewController() else {
            throw BridgeError.message("Tiskový dialog nejde otevřít.")
        }
        return try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Any?, Error>) in
            let done: UIPrintInteractionController.CompletionHandler = { _, completed, error in
                if let error { continuation.resume(throwing: error) } else { continuation.resume(returning: completed) }
            }
            let shown: Bool
            if host.traitCollection.userInterfaceIdiom == .pad {
                shown = controller.present(from: Tisk.anchor(host), in: host.view, animated: true, completionHandler: done)
            } else {
                shown = controller.present(animated: true, completionHandler: done)
            }
            if !shown { continuation.resume(throwing: BridgeError.message("Tiskový dialog nejde otevřít.")) }
        }
    }

    /// Papír nejbližší stránce: štítek na štítek, faktura na A4.
    func printInteractionController(_ printInteractionController: UIPrintInteractionController,
                                    choosePaper paperList: [UIPrintPaper]) -> UIPrintPaper {
        UIPrintPaper.bestPaper(forPageSize: pageSize, withPapersFrom: paperList)
    }

    private static func firstPage(_ data: Data) -> CGSize {
        guard let provider = CGDataProvider(data: data as CFData),
              let page = CGPDFDocument(provider)?.page(at: 1) else { return CGSize(width: 595, height: 842) }
        return page.getBoxRect(.mediaBox).size
    }

    private static func anchor(_ host: UIViewController) -> CGRect {
        CGRect(x: host.view.bounds.midX, y: host.view.bounds.midY, width: 1, height: 1)
    }

    // MARK: - Sdílení

    /// Uložit do Souborů, poslat e-mailem… Vrací, jestli se něco stalo.
    func share(_ options: [String: Any]) async throws -> Any? {
        guard let data = Data(base64Encoded: options["pdf"] as? String ?? ""), !data.isEmpty,
              let host = MediaPicker.topViewController() else {
            throw BridgeError.message("PDF se nepodařilo předat.")
        }
        let file = Files.scratch.appendingPathComponent("\(options["nazev"] as? String ?? "quentino").pdf")
        try data.write(to: file, options: .atomic)
        let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = host.view
        sheet.popoverPresentationController?.sourceRect = Tisk.anchor(host)
        return await withCheckedContinuation { (continuation: CheckedContinuation<Any?, Never>) in
            sheet.completionWithItemsHandler = { _, completed, _, _ in
                try? FileManager.default.removeItem(at: file)
                continuation.resume(returning: completed)
            }
            host.present(sheet, animated: true)
        }
    }
}
