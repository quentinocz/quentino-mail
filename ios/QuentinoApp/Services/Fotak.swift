import UIKit

/// Vyfocení fotky. Vrací snímek, nebo `nil`, když si to člověk rozmyslí.
@MainActor
enum Fotak {
    private static var retained: PhotoTaker?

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
