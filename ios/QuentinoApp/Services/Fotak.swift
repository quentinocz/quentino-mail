import UIKit
import UniformTypeIdentifiers

/// Vyfocení fotky. Vrací snímek, nebo `nil`, když si to člověk rozmyslí.
@MainActor
enum Fotak {
    private static var retained: NSObject?

    static func available() -> Bool {
        UIImagePickerController.isSourceTypeAvailable(.camera)
    }

    static func take() async throws -> UIImage? {
        guard available() else { throw BridgeError.message("Fotoaparát není k dispozici.") }
        guard let host = MediaPicker.topViewController() else { return nil }
        defer { retained = nil }
        return await withCheckedContinuation { (continuation: CheckedContinuation<UIImage?, Never>) in
            let taker = PhotoTaker { continuation.resume(returning: $0) }
            retained = taker
            let camera = UIImagePickerController()
            camera.sourceType = .camera
            camera.delegate = taker
            camera.modalPresentationStyle = .fullScreen
            host.present(camera, animated: true)
        }
    }

    /// Natočené video. Vrací cestu ke kopii ve složce aplikace.
    static func film() async throws -> String? {
        guard available() else { throw BridgeError.message("Fotoaparát není k dispozici.") }
        guard let host = MediaPicker.topViewController() else { return nil }
        defer { retained = nil }
        return await withCheckedContinuation { (continuation: CheckedContinuation<String?, Never>) in
            let taker = VideoTaker { continuation.resume(returning: $0) }
            retained = taker
            let camera = UIImagePickerController()
            camera.sourceType = .camera
            camera.mediaTypes = [UTType.movie.identifier]
            camera.cameraCaptureMode = .video
            camera.videoQuality = .typeHigh
            camera.delegate = taker
            camera.modalPresentationStyle = .fullScreen
            host.present(camera, animated: true)
        }
    }

    /// Nejdelší strana fotky do příspěvku. Instagram víc než 1440 na šířku stejně zmenší.
    private nonisolated static let longest: CGFloat = 2160

    /// Fotky do příspěvku: z fotoaparátu, nebo vybrané z knihovny (tam i videa).
    static func photos(fromLibrary: Bool) async throws -> [String] {
        if !fromLibrary {
            guard let shot = try await take(), let photo = jpeg(shot, longest: longest, quality: 0.9) else { return [] }
            let file = IgMedia.mediaDirectory.appendingPathComponent("foto-\(Int(Date().timeIntervalSince1970 * 1000)).jpg")
            try photo.data.write(to: file, options: .atomic)
            return [file.path]
        }
        let paths = await MediaPicker.pickMedia(limit: 10)
        return await Task.detached(priority: .userInitiated) { paths.map(shrink) }.value
    }

    /// Velkou fotku zmenší; co je v pořádku, nechá být.
    private nonisolated static func shrink(_ path: String) -> String {
        guard !IgMedia.isVideo(path), let image = UIImage(contentsOfFile: path),
              max(image.size.width, image.size.height) * image.scale > longest,
              let photo = jpeg(image, longest: longest, quality: 0.9) else { return path }
        let target = ((path as NSString).deletingPathExtension as NSString).appendingPathExtension("jpg") ?? path
        guard (try? photo.data.write(to: URL(fileURLWithPath: target), options: .atomic)) != nil else { return path }
        if target != path { try? FileManager.default.removeItem(atPath: path) }
        return target
    }

    /// Obrázek (soubor nebo data) jako JPEG, případně oříznutý ze středu na výšku.
    nonisolated static func convert(_ input: [String: Any]) throws -> Bool {
        let source: UIImage?
        if let file = input["soubor"] as? String {
            source = UIImage(contentsOfFile: Files.resolve(file) ?? file)
        } else {
            source = Data(base64Encoded: input["data"] as? String ?? "").flatMap { UIImage(data: $0) }
        }
        guard let source else { throw BridgeError.message("Obrázek se nepodařilo přečíst.") }
        let ratio = (input["pomer"] as? NSNumber)?.doubleValue ?? 0
        let width = source.size.width * source.scale
        let height = source.size.height * source.scale
        let size = CGSize(width: width, height: ratio > 0 ? min(height, (width * ratio).rounded()) : height)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let drawn = UIGraphicsImageRenderer(size: size, format: format).image { _ in
            source.draw(in: CGRect(x: 0, y: (size.height - height) / 2, width: width, height: height))
        }
        guard let data = drawn.jpegData(compressionQuality: 0.92) else { throw BridgeError.message("Obrázek se nepodařilo uložit.") }
        let target = URL(fileURLWithPath: input["cil"] as? String ?? "")
        try? FileManager.default.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
        try data.write(to: target, options: .atomic)
        return true
    }

    /// Fotka srovnaná podle orientace a zmenšená na rozumnou velikost.
    nonisolated static func jpeg(_ image: UIImage, longest: CGFloat, quality: CGFloat) -> (data: Data, width: Int, height: Int)? {
        let pixels = CGSize(width: image.size.width * image.scale, height: image.size.height * image.scale)
        let ratio = min(1, longest / max(pixels.width, pixels.height, 1))
        let size = CGSize(width: (pixels.width * ratio).rounded(), height: (pixels.height * ratio).rounded())
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let drawn = UIGraphicsImageRenderer(size: size, format: format).image { _ in
            image.draw(in: CGRect(origin: .zero, size: size))
        }
        guard let data = drawn.jpegData(compressionQuality: quality) else { return nil }
        return (data, Int(size.width), Int(size.height))
    }
}

private final class VideoTaker: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
    private var finished: ((String?) -> Void)?

    init(_ finished: @escaping (String?) -> Void) {
        self.finished = finished
    }

    private func done(_ picker: UIImagePickerController, _ path: String?) {
        let callback = finished
        finished = nil
        picker.dismiss(animated: true) { callback?(path) }
    }

    func imagePickerController(_ picker: UIImagePickerController,
                               didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
        // Systémová kopie po zavření zmizí — přesune se hned
        guard let source = info[.mediaURL] as? URL else { return done(picker, nil) }
        let target = IgMedia.mediaDirectory.appendingPathComponent("video-\(Int(Date().timeIntervalSince1970)).\(source.pathExtension)")
        let moved = (try? FileManager.default.moveItem(at: source, to: target)) != nil
        done(picker, moved ? target.path : nil)
    }

    func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
        done(picker, nil)
    }
}

private final class PhotoTaker: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
    private var finished: ((UIImage?) -> Void)?

    init(_ finished: @escaping (UIImage?) -> Void) {
        self.finished = finished
    }

    private func done(_ picker: UIImagePickerController, _ image: UIImage?) {
        let callback = finished
        finished = nil
        picker.dismiss(animated: true) { callback?(image) }
    }

    func imagePickerController(_ picker: UIImagePickerController,
                               didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
        done(picker, info[.originalImage] as? UIImage)
    }

    func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
        done(picker, nil)
    }
}
