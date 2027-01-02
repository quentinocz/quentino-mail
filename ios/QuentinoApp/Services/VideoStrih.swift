import AVFoundation
import CoreImage
import UIKit
import UniformTypeIdentifiers

/**
 Střih videa na telefonu — to, co na Macu dělá ffmpeg.

 Projekt, časy, přechody i překlad titulků počítá společné jádro
 (`src/main/instagram/videoedit.ts`) a pošle sem hotový plán: které úseky
 ze kterých souborů, kdy začínají, jaký je mezi nimi přechod, jaké průhledné
 obrázky s titulky přes ně patří a co se zvukem. Díky tomu vypadá video
 z telefonu stejně jako z počítače a titulky sedí na tentýž snímek.
 */
enum VideoStrih {
    // MARK: - Vlastnosti souboru

    /// Soubor uložený starší instalací má jinou složku; dohledá se.
    private static func url(_ raw: String) throws -> URL {
        guard let path = Files.resolve(raw) else {
            throw BridgeError.message("Soubor „\((raw as NSString).lastPathComponent)\" už v telefonu není.")
        }
        return URL(fileURLWithPath: path)
    }

    static func describe(_ raw: String) async throws -> [String: Any] {
        let asset = AVURLAsset(url: try url(raw))
        let length = try await asset.load(.duration).seconds
        let video = try await asset.loadTracks(withMediaType: .video).first
        let audio = try await asset.loadTracks(withMediaType: .audio).first
        guard video != nil || audio != nil else {
            throw BridgeError.message("Soubor „\((raw as NSString).lastPathComponent)\" se nepodařilo přečíst.")
        }
        var width = 0
        var height = 0
        if let video {
            let (size, turn) = try await video.load(.naturalSize, .preferredTransform)
            let shown = CGRect(origin: .zero, size: size).applying(turn)
            width = Int(shown.width.rounded())
            height = Int(shown.height.rounded())
        }
        let out: [String: Any] = [
            "soubor": raw, "delka": length.isFinite ? length : 0, "sirka": width, "vyska": height,
            "zvuk": audio != nil, "prehratelne": true
        ]
        return out
    }

    /// Snímky do pásku pod video. Vrací obrázky rovnou pro rozhraní.
    static func frames(_ raw: String, at times: [Double], width: CGFloat) async throws -> [String] {
        let generator = AVAssetImageGenerator(asset: AVURLAsset(url: try url(raw)))
        generator.appliesPreferredTrackTransform = true
        generator.maximumSize = CGSize(width: width * 2, height: width * 4)
        // Přesný snímek by se hledal dlouho; pro orientaci stačí nejbližší
        generator.requestedTimeToleranceBefore = time(0.2)
        generator.requestedTimeToleranceAfter = time(0.2)
        var out: [String] = []
        for moment in times.prefix(40) {
            guard let image = try? await generator.image(at: time(max(0, moment))).image,
                  let data = UIImage(cgImage: image).jpegData(compressionQuality: 0.6) else {
                out.append("")
                continue
            }
            out.append("data:image/jpeg;base64,\(data.base64EncodedString())")
        }
        return out
    }

    fileprivate static func time(_ seconds: Double) -> CMTime {
        CMTime(seconds: seconds, preferredTimescale: 600)
    }

    private static func number(_ value: Any?) -> Double {
        (value as? NSNumber)?.doubleValue ?? 0
    }

    // MARK: - Vykreslení

    private static let lock = NSLock()
    private static var stopped = false

    static func stop() {
        lock.lock()
        stopped = true
        lock.unlock()
    }

    private static func isStopped() -> Bool {
        lock.lock()
        defer { lock.unlock() }
        return stopped
    }

    private static func allow() {
        lock.lock()
        stopped = false
        lock.unlock()
    }

    static func render(_ plan: [String: Any], to rawTarget: String, progress: @escaping (Int) -> Void) async throws {
        allow()
        let target = URL(fileURLWithPath: rawTarget)
        let size = CGSize(width: number(plan["sirka"]), height: number(plan["vyska"]))
        let length = number(plan["delka"])
        guard size.width > 0, size.height > 0, length > 0 else { throw BridgeError.message("Video by nemělo žádnou délku.") }

        let (pieces, sounds) = try await loadPieces(plan)
        let sound = try await audio(of: plan, pieces: pieces, sources: sounds, length: length)
        let painter = Painter(pieces: pieces, titles: try titles(of: plan), size: size)

        try? FileManager.default.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? FileManager.default.removeItem(at: target)
        let awake = await Awake.begin()
        do {
            try await write(painter, sound: sound, format: plan["format"] as? String ?? "",
                            length: length, to: target, progress: progress)
            await awake.end()
        } catch {
            await awake.end()
            try? FileManager.default.removeItem(at: target)
            throw error
        }
    }

    /// Po dobu vykreslování se displej nezhasne a krátké odskočení jinam práci nezabije.
    @MainActor
    private final class Awake {
        private var task = UIBackgroundTaskIdentifier.invalid

        static func begin() -> Awake {
            let awake = Awake()
            UIApplication.shared.isIdleTimerDisabled = true
            awake.task = UIApplication.shared.beginBackgroundTask(withName: "video") { awake.finish() }
            return awake
        }

        func end() {
            UIApplication.shared.isIdleTimerDisabled = false
            finish()
        }

        private func finish() {
            guard task != .invalid else { return }
            UIApplication.shared.endBackgroundTask(task)
            task = .invalid
        }
    }

    // MARK: Záběry

    /// Jeden úsek ve výsledném videu.
    struct Piece {
        var asset: AVURLAsset
        var track: AVAssetTrack
        /// Začátek úseku ve zdrojovém souboru.
        var from: Double
        var start: Double
        var end: Double
        /// Délka přechodu před úsekem (0 = střih) a jeho druh.
        var fade: Double
        var kind: String
        var turn: CGAffineTransform
        var zoom: CGFloat
        var shiftX: CGFloat
        var shiftY: CGFloat
    }

    private static func loadPieces(_ plan: [String: Any]) async throws -> (pieces: [Piece], sounds: [AVAssetTrack?]) {
        let clips = plan["klipy"] as? [[String: Any]] ?? []
        let fades = plan["prechody"] as? [[String: Any]] ?? []
        var assets: [String: AVURLAsset] = [:]
        var out: [Piece] = []
        var sounds: [AVAssetTrack?] = []
        for (index, clip) in clips.enumerated() {
            let file = clip["soubor"] as? String ?? ""
            let asset: AVURLAsset
            if let known = assets[file] { asset = known } else { asset = AVURLAsset(url: try url(file)) }
            assets[file] = asset
            guard let track = try await asset.loadTracks(withMediaType: .video).first else {
                throw BridgeError.message("Záběr \(index + 1) nemá obraz.")
            }
            let turn = try await track.load(.preferredTransform)
            // Ztlumený záběr se chová, jako by zvuk neměl
            let audible = (clip["zvuk"] as? NSNumber)?.boolValue ?? true
            let sound = try await asset.loadTracks(withMediaType: .audio).first
            sounds.append(audible ? sound : nil)
            let from = number(clip["od"])
            let start = number(clip["start"])
            let fade: [String: Any] = index < fades.count ? fades[index] : [:]
            out.append(Piece(
                asset: asset, track: track, from: from, start: start, end: start + number(clip["do"]) - from,
                fade: index == 0 ? 0 : number(fade["delka"]), kind: fade["xfade"] as? String ?? "", turn: turn,
                zoom: CGFloat(max(1, number(clip["zoom"]))), shiftX: CGFloat(number(clip["x"])), shiftY: CGFloat(number(clip["y"]))
            ))
        }
        guard !out.isEmpty else { throw BridgeError.message("Zatím tu není žádný záběr.") }
        return (out, sounds)
    }

    struct Title {
        let image: CIImage
        let from: Double
        let to: Double
    }

    private static func titles(of plan: [String: Any]) throws -> [Title] {
        try (plan["overlays"] as? [[String: Any]] ?? []).map { item in
            let file = try url(item["soubor"] as? String ?? "")
            guard let image = CIImage(contentsOf: file) else { throw BridgeError.message("Titulek se nepodařilo nakreslit.") }
            return Title(image: image, from: number(item["od"]), to: number(item["do"]))
        }
    }

    // MARK: Zvuk

    private struct Sound {
        let asset: AVComposition
        let tracks: [AVAssetTrack]
        let mix: AVAudioMix
    }

    /// Až tři vrstvy: zvuk ze záběrů, vlastní (hlas) a hudba pod celým videem.
    private static func audio(of plan: [String: Any], pieces: [Piece], sources: [AVAssetTrack?], length: Double) async throws -> Sound? {
        let composition = AVMutableComposition()
        let wanted = plan["zvuk"] as? [String: Any] ?? [:]
        let kind = wanted["druh"] as? String ?? "original"
        var tracks: [AVAssetTrack] = []
        var inputs: [AVAudioMixInputParameters] = []

        let original = (plan["original"] as? NSNumber)?.floatValue ?? (kind == "original" ? 1 : 0)
        if original > 0 {
            for part in originalSound(into: composition, pieces: pieces, sources: sources, level: original) {
                tracks.append(part.track)
                inputs.append(part.input)
            }
        }

        if kind == "soubor", let file = wanted["soubor"] as? String, !file.isEmpty {
            let asset = AVURLAsset(url: try url(file))
            if let source = try await asset.loadTracks(withMediaType: .audio).first,
               let track = composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) {
                let from = max(0, number(wanted["od"]))
                let end = number(wanted["do"])
                let available = try await source.load(.timeRange)
                let range = CMTimeRange(start: time(from), duration: time(min(length, end > from ? end - from : length)))
                try track.insertTimeRange(range.intersection(available), of: source, at: .zero)
                let level = (wanted["hlasitost"] as? NSNumber)?.floatValue ?? 1
                let input = AVMutableAudioMixInputParameters(track: track)
                input.setVolume(level, at: .zero)
                // Na konci se ztiší, ať neskončí useknutý
                let last = max(0, length - 0.4)
                input.setVolumeRamp(fromStartVolume: level, toEndVolume: 0,
                                    timeRange: CMTimeRange(start: time(last), end: time(length)))
                tracks.append(track)
                inputs.append(input)
            }
        }

        if let music = plan["hudba"] as? [String: Any], let file = music["soubor"] as? String, !file.isEmpty {
            let asset = AVURLAsset(url: try url(file))
            if let source = try await asset.loadTracks(withMediaType: .audio).first,
               let track = composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) {
                let available = try await source.load(.timeRange)
                let first = available.start.seconds
                let whole = available.duration.seconds
                // Kratší skladba se opakuje, dokud video neskončí
                var from = max(0, number(music["od"]))
                if from > whole - 0.5 { from = 0 }
                var at = 0.0
                while at < length - 0.01, whole > 0.2 {
                    let take = min(whole - from, length - at)
                    try track.insertTimeRange(CMTimeRange(start: time(first + from), duration: time(take)), of: source, at: time(at))
                    at += take
                    from = 0
                }
                let level = (music["hlasitost"] as? NSNumber)?.floatValue ?? 1
                let rise = min(0.4, length / 3)
                let fall = min(1.5, length / 3)
                let input = AVMutableAudioMixInputParameters(track: track)
                input.setVolumeRamp(fromStartVolume: 0, toEndVolume: level, timeRange: CMTimeRange(start: .zero, end: time(rise)))
                input.setVolumeRamp(fromStartVolume: level, toEndVolume: 0, timeRange: CMTimeRange(start: time(length - fall), end: time(length)))
                tracks.append(track)
                inputs.append(input)
            }
        }

        guard !tracks.isEmpty else { return nil }
        let mix = AVMutableAudioMix()
        mix.inputParameters = inputs
        return Sound(asset: composition, tracks: tracks, mix: mix)
    }

    /// Jen zvuk výsledku — náhled v okně neumí měnit hlasitost, tak si pustí hotový.
    static func mixdown(_ plan: [String: Any], to rawTarget: String) async throws -> Bool {
        let (pieces, sounds) = try await loadPieces(plan)
        guard let sound = try await audio(of: plan, pieces: pieces, sources: sounds, length: number(plan["delka"])) else { return false }
        guard let export = AVAssetExportSession(asset: sound.asset, presetName: AVAssetExportPresetAppleM4A) else {
            throw BridgeError.message("Zvuk se nepodařilo připravit.")
        }
        let target = URL(fileURLWithPath: rawTarget)
        try? FileManager.default.removeItem(at: target)
        export.outputURL = target
        export.outputFileType = .m4a
        export.audioMix = sound.mix
        await export.export()
        guard export.status == .completed else { throw export.error ?? BridgeError.message("Zvuk se nepodařilo připravit.") }
        return true
    }

    /// Zvuk ze záběrů; v přechodu se prolne stejně dlouho jako obraz.
    private static func originalSound(into composition: AVMutableComposition, pieces: [Piece], sources: [AVAssetTrack?],
                                      level: Float) -> [(track: AVAssetTrack, input: AVAudioMixInputParameters)] {
        var tracks: [(track: AVMutableCompositionTrack, end: Double, input: AVMutableAudioMixInputParameters)] = []
        for (index, piece) in pieces.enumerated() {
            guard let sound = sources[index] else { continue }
            var slot = tracks.firstIndex { $0.end <= piece.start + 0.001 }
            if slot == nil {
                guard let fresh = composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) else { continue }
                tracks.append((fresh, 0, AVMutableAudioMixInputParameters(track: fresh)))
                slot = tracks.count - 1
            }
            guard let slot else { continue }
            let range = CMTimeRange(start: time(piece.from), duration: time(piece.end - piece.start))
            // Zvuk bývá o kousek kratší než obraz; chybějící konec je ticho
            try? tracks[slot].track.insertTimeRange(range, of: sound, at: time(piece.start))
            tracks[slot].end = piece.end

            let input = tracks[slot].input
            if piece.fade > 0 {
                input.setVolumeRamp(fromStartVolume: 0, toEndVolume: level,
                                    timeRange: CMTimeRange(start: time(piece.start), duration: time(piece.fade)))
            } else {
                input.setVolume(level, at: time(piece.start))
            }
            guard index + 1 < pieces.count, pieces[index + 1].fade > 0 else { continue }
            let next = pieces[index + 1]
            input.setVolumeRamp(fromStartVolume: level, toEndVolume: 0,
                                timeRange: CMTimeRange(start: time(next.start), end: time(min(piece.end, next.start + next.fade))))
        }
        return tracks.map { ($0.track, $0.input) }
    }

    // MARK: Zápis

    private static let rate = 30.0
    private static let pixels: [String: Any] = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]

    private static func write(_ painter: Painter, sound: Sound?, format: String, length: Double,
                              to target: URL, progress: @escaping (Int) -> Void) async throws {
        let hevc = format.contains("hevc")
        let writer = try AVAssetWriter(outputURL: target, fileType: format.hasPrefix("mov") ? .mov : .mp4)
        // Hlavička na začátek: bez ní Meta video odmítá (chyby řady 22070xx)
        writer.shouldOptimizeForNetworkUse = true
        var quality: [String: Any] = [
            AVVideoAverageBitRateKey: hevc ? 6_000_000 : 10_000_000,
            AVVideoExpectedSourceFrameRateKey: 30,
            AVVideoMaxKeyFrameIntervalKey: 60
        ]
        if !hevc { quality[AVVideoProfileLevelKey] = AVVideoProfileLevelH264HighAutoLevel }
        let colors: [String: Any] = [
            AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
            AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
            AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2
        ]
        let codec: AVVideoCodecType = hevc ? .hevc : .h264
        let pictureInput = AVAssetWriterInput(mediaType: .video, outputSettings: [
            AVVideoCodecKey: codec, AVVideoWidthKey: Int(painter.size.width), AVVideoHeightKey: Int(painter.size.height),
            AVVideoCompressionPropertiesKey: quality, AVVideoColorPropertiesKey: colors
        ])
        pictureInput.expectsMediaDataInRealTime = false
        writer.add(pictureInput)
        let pictures = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: pictureInput, sourcePixelBufferAttributes: [
            kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
            kCVPixelBufferWidthKey as String: Int(painter.size.width), kCVPixelBufferHeightKey as String: Int(painter.size.height)
        ])

        var reader: AVAssetReader?
        var soundPair: (output: AVAssetReaderAudioMixOutput, input: AVAssetWriterInput)?
        if let sound {
            let source = try AVAssetReader(asset: sound.asset)
            source.timeRange = CMTimeRange(start: .zero, duration: time(length))
            let output = AVAssetReaderAudioMixOutput(audioTracks: sound.tracks, audioSettings: nil)
            output.audioMix = sound.mix
            source.add(output)
            reader = source
            let input = AVAssetWriterInput(mediaType: .audio, outputSettings: [
                AVFormatIDKey: kAudioFormatMPEG4AAC, AVNumberOfChannelsKey: 2,
                AVSampleRateKey: 48_000, AVEncoderBitRateKey: 128_000
            ])
            input.expectsMediaDataInRealTime = false
            writer.add(input)
            soundPair = (output, input)
        }

        if let reader, !reader.startReading() { throw reader.error ?? BridgeError.message("Zvuk se nepodařilo přečíst.") }
        guard writer.startWriting() else { throw writer.error ?? BridgeError.message("Video se nepodařilo zapsat.") }
        writer.startSession(atSourceTime: .zero)

        let total = max(1, Int((length * rate).rounded()))
        let failure = Failure()
        await withTaskGroup(of: Void.self) { group in
            group.addTask {
                var index = 0
                var shown = -1
                await feed(pictureInput, queue: "cz.quentino.video.obraz") {
                    guard index < total, !isStopped(), let pool = pictures.pixelBufferPool else { return false }
                    return autoreleasepool {
                        var buffer: CVPixelBuffer?
                        CVPixelBufferPoolCreatePixelBuffer(nil, pool, &buffer)
                        guard let buffer else { return false }
                        do { try painter.draw(at: Double(index) / rate, into: buffer) } catch { failure.error = error; return false }
                        guard pictures.append(buffer, withPresentationTime: CMTime(value: CMTimeValue(index), timescale: 30)) else { return false }
                        index += 1
                        let percent = min(99, index * 100 / total)
                        if percent != shown { shown = percent; progress(percent) }
                        return true
                    }
                }
            }
            if let soundPair {
                group.addTask {
                    await feed(soundPair.input, queue: "cz.quentino.video.zvuk") {
                        guard !isStopped(), let sample = soundPair.output.copyNextSampleBuffer() else { return false }
                        return soundPair.input.append(sample)
                    }
                }
            }
        }

        if isStopped() || failure.error != nil {
            reader?.cancelReading()
            writer.cancelWriting()
            throw failure.error ?? BridgeError.message("Vykreslování zastaveno.")
        }
        if writer.status == .writing { await writer.finishWriting() }
        guard writer.status == .completed else {
            throw writer.error ?? BridgeError.message("Video se nepodařilo dokončit.")
        }
    }

    private final class Failure { var error: Error? }

    /// Volá `next`, dokud zápis bere další data a dokud je co dát.
    private static func feed(_ input: AVAssetWriterInput, queue: String, next: @escaping () -> Bool) async {
        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            var finished = false
            input.requestMediaDataWhenReady(on: DispatchQueue(label: queue)) {
                while input.isReadyForMoreMediaData, !finished {
                    if next() { continue }
                    finished = true
                    input.markAsFinished()
                    continuation.resume()
                }
            }
        }
    }

    // MARK: - Skládání snímků

    /// Čte snímky jednoho úseku za sebou; mezi nimi drží ten poslední.
    private final class Frames {
        private let reader: AVAssetReader
        private let output: AVAssetReaderTrackOutput
        private var current: CVPixelBuffer?
        private var waiting: CMSampleBuffer?

        init(_ piece: Piece) throws {
            reader = try AVAssetReader(asset: piece.asset)
            // O chlup víc na konci: zaokrouhlený čas posledního snímku nesmí vyjít naprázdno
            reader.timeRange = CMTimeRange(start: time(piece.from), duration: time(piece.end - piece.start + 0.1))
            output = AVAssetReaderTrackOutput(track: piece.track, outputSettings: pixels)
            output.alwaysCopiesSampleData = false
            reader.add(output)
            guard reader.startReading() else { throw reader.error ?? BridgeError.message("Záběr se nepodařilo přečíst.") }
        }

        func frame(at moment: Double) -> CVPixelBuffer? {
            while true {
                if waiting == nil { waiting = output.copyNextSampleBuffer() }
                guard let sample = waiting else { break }
                let when = CMSampleBufferGetPresentationTimeStamp(sample).seconds
                guard current == nil || when <= moment + 0.002 else { break }
                if let image = CMSampleBufferGetImageBuffer(sample) { current = image }
                waiting = nil
            }
            return current
        }

        deinit { reader.cancelReading() }
    }

    /// Jeden snímek výsledku: záběr (nebo dva v přechodu) a přes něj titulky.
    private final class Painter {
        let size: CGSize
        private let pieces: [Piece]
        private let titles: [Title]
        private var opened: [Int: Frames] = [:]
        private let context = CIContext(options: [.cacheIntermediates: false])
        private let space = CGColorSpace(name: CGColorSpace.itur_709) ?? CGColorSpaceCreateDeviceRGB()

        init(pieces: [Piece], titles: [Title], size: CGSize) {
            self.pieces = pieces
            self.titles = titles
            self.size = size
        }

        func draw(at moment: Double, into buffer: CVPixelBuffer) throws {
            let bounds = CGRect(origin: .zero, size: size)
            var result = CIImage(color: .black).cropped(to: bounds)
            var visible = pieces.indices.filter { pieces[$0].start <= moment + 0.001 && moment < pieces[$0].end - 0.001 }
            if visible.isEmpty { visible = [pieces.count - 1] }
            opened = opened.filter { visible.contains($0.key) }
            for index in visible {
                let piece = pieces[index]
                let frames = try opened[index] ?? Frames(piece)
                opened[index] = frames
                guard let source = frames.frame(at: piece.from + moment - piece.start) else { continue }
                let picture = place(source, piece)
                let share = piece.fade > 0 ? (moment - piece.start) / piece.fade : 1
                result = index == visible[0] || share >= 1 ? picture : blend(result, picture, kind: piece.kind, share: max(0, share), bounds)
            }
            for title in titles where moment >= title.from && moment <= title.to {
                result = title.image.composited(over: result)
            }
            context.render(result.cropped(to: bounds), to: buffer, bounds: bounds, colorSpace: space)
        }

        /// Otočení podle telefonu, vyplnění formátu a výřez — totéž, co `stavbaFiltru` na Macu.
        private func place(_ buffer: CVPixelBuffer, _ piece: Piece) -> CIImage {
            // Otočení počítá s osou Y dolů, Core Image ji má nahoru
            let turn = CGAffineTransform(a: piece.turn.a, b: -piece.turn.b, c: -piece.turn.c, d: piece.turn.d, tx: 0, ty: 0)
            // iPhone natáčí i v HDR; výsledek je obyčejné SDR, jinak by na cizím telefonu zbledl
            var image = CIImage(cvPixelBuffer: buffer, options: [.toneMapHDRtoSDR: true]).transformed(by: turn)
            image = image.transformed(by: CGAffineTransform(translationX: -image.extent.minX, y: -image.extent.minY))
            let fill = max(size.width / image.extent.width, size.height / image.extent.height) * piece.zoom
            image = image.transformed(by: CGAffineTransform(scaleX: fill, y: fill))
            let left = (image.extent.width - size.width) / 2 + size.width * (piece.zoom - 1) / 2 * piece.shiftX
            let bottom = (image.extent.height - size.height) / 2 - size.height * (piece.zoom - 1) / 2 * piece.shiftY
            return image
                .transformed(by: CGAffineTransform(translationX: -left, y: -bottom))
                .cropped(to: CGRect(origin: .zero, size: size))
        }

        private func blend(_ old: CIImage, _ new: CIImage, kind: String, share: Double, _ bounds: CGRect) -> CIImage {
            func mix(_ from: CIImage, _ to: CIImage, _ amount: Double) -> CIImage {
                from.applyingFilter("CIDissolveTransition", parameters: [kCIInputTargetImageKey: to, kCIInputTimeKey: amount])
            }
            func masked(_ mask: CIImage) -> CIImage {
                new.applyingFilter("CIBlendWithMask", parameters: [
                    kCIInputBackgroundImageKey: old, kCIInputMaskImageKey: mask.cropped(to: bounds)
                ])
            }
            switch kind {
            case "fadeblack", "fadewhite":
                let solid = CIImage(color: kind == "fadeblack" ? .black : .white).cropped(to: bounds)
                return share < 0.5 ? mix(old, solid, share * 2) : mix(solid, new, share * 2 - 1)
            case "slideleft":
                let move = bounds.width * CGFloat(share)
                return new.transformed(by: CGAffineTransform(translationX: bounds.width - move, y: 0))
                    .composited(over: old.transformed(by: CGAffineTransform(translationX: -move, y: 0)))
                    .cropped(to: bounds)
            case "circleopen":
                let radius = hypot(bounds.width, bounds.height) / 2 * CGFloat(share)
                let circle = CIFilter(name: "CIRadialGradient", parameters: [
                    "inputCenter": CIVector(x: bounds.midX, y: bounds.midY),
                    "inputRadius0": radius, "inputRadius1": radius + 3,
                    "inputColor0": CIColor.white, "inputColor1": CIColor.black
                ])?.outputImage
                return circle.map(masked) ?? mix(old, new, share)
            case "dissolve":
                guard let noise = CIFilter(name: "CIRandomGenerator")?.outputImage else { return mix(old, new, share) }
                // Náhodná zrna; čím dál víc jich ukazuje nový záběr
                let row = CIVector(x: -30, y: 0, z: 0, w: 0)
                let lift = CGFloat(31 * share)
                let grain = noise.transformed(by: CGAffineTransform(scaleX: 2, y: 2)).applyingFilter("CIColorMatrix", parameters: [
                    "inputRVector": row, "inputGVector": row, "inputBVector": row,
                    "inputAVector": CIVector(x: 0, y: 0, z: 0, w: 0),
                    "inputBiasVector": CIVector(x: lift, y: lift, z: lift, w: 1)
                ]).applyingFilter("CIColorClamp")
                return masked(grain)
            default:
                return mix(old, new, share)
            }
        }
    }
}

// MARK: - Mluvené slovo

/// Nahrávání z mikrofonu k videu. Jedno naráz.
@MainActor
enum Mikrofon {
    private static var recorder: AVAudioRecorder?

    static func start() async throws {
        recorder?.stop()
        let session = AVAudioSession.sharedInstance()
        let allowed = await withCheckedContinuation { (continuation: CheckedContinuation<Bool, Never>) in
            session.requestRecordPermission { continuation.resume(returning: $0) }
        }
        guard allowed else {
            throw BridgeError.message("Aplikace nemá povolený mikrofon. Zapneš ho v Nastavení iPhonu → Quentino App → Mikrofon.")
        }
        try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker])
        try session.setActive(true)
        let file = IgMedia.mediaDirectory.appendingPathComponent("hlas-\(Int(Date().timeIntervalSince1970)).m4a")
        let fresh = try AVAudioRecorder(url: file, settings: [
            AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 48_000,
            AVNumberOfChannelsKey: 1, AVEncoderBitRateKey: 128_000
        ])
        guard fresh.record() else { throw BridgeError.message("Nahrávání se nepodařilo spustit.") }
        recorder = fresh
    }

    /// Ukončí nahrávání a vrátí soubor; `nil`, když se nic nenahrávalo.
    static func stop() -> String? {
        guard let current = recorder else { return nil }
        current.stop()
        recorder = nil
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback)
        try? session.setActive(false, options: .notifyOthersOnDeactivation)
        return current.url.path
    }
}
