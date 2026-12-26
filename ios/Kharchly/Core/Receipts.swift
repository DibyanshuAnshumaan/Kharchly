import CryptoKit
import Foundation
import ImageIO
import Observation
import PDFKit
import UniformTypeIdentifiers

/// Pictures of receipts and payments. They have a folder of their own on this iPhone, and the app's data doesn't mention them:
/// so no backup, export or upload can take one along. The folder is also left out of the iPhone's own iCloud Backup.
@MainActor @Observable
final class Receipts {
    /// The pictures of each expense, the oldest first.
    private(set) var files: [String: [URL]] = [:]
    nonisolated let folder: URL
    /// Most pictures one expense can have.
    nonisolated static let most = 10
    nonisolated private static let gone = "gone"
    init(_ folder: URL) { self.folder = folder }

    /// The expense a file belongs to is the first part of its name. An id from a made-up backup could hold "../", so an unusual one is scrambled.
    nonisolated static func key(_ id: String) -> String {
        let plain = !id.isEmpty && id.utf8.count <= 64 && id.utf8.allSatisfy { ($0 >= 97 && $0 <= 122) || ($0 >= 48 && $0 <= 57) || $0 == 45 }
        return plain ? id : "x" + SHA256.hash(data: Data(id.utf8)).prefix(20).map { String(format: "%02x", $0) }.joined()
    }
    func of(_ id: String) -> [URL] { files.isEmpty ? [] : files[Self.key(id)] ?? [] }
    var count: Int { files.values.reduce(0) { $0 + $1.count } }

    /// Looks through the folder, away from the screen, and finishes deleting what was deleted last time.
    func open() async {
        let folder = folder
        let found = await Task.detached(priority: .userInitiated) { () -> [String: [URL]] in
            var out: [String: [URL]] = [:]
            for name in ((try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []).sorted() {
                let url = folder.appending(path: name)
                if url.pathExtension == Self.gone { try? FileManager.default.removeItem(at: url) } else if let key = name.split(separator: "_").first, name.contains("_") { out[String(key), default: []].append(url) }
            }
            return out
        }.value
        // One added in the meantime stays.
        files.merge(found) { here, there in (here + there.filter { !here.contains($0) }).sorted { $0.lastPathComponent < $1.lastPathComponent } }
    }
    /// Makes these the pictures of an expense. New ones are moved in, and ones that are no longer listed go.
    func set(_ pictures: [URL], for id: String) {
        let key = Self.key(id), old = files[key] ?? []
        guard pictures != old else { return }
        var kept: [URL] = []
        for (n, url) in pictures.prefix(Self.most).enumerated() {
            if old.contains(url) { kept.append(url); continue }
            // Named by the moment, so they stay in the order they were added.
            let to = folder.appending(path: "\(key)_\(Int(Date().timeIntervalSince1970 * 1000))\(n)_\(UUID().uuidString.prefix(8)).\(url.pathExtension)")
            do { try Self.prepare(folder); try FileManager.default.moveItem(at: url, to: to); kept.append(to) } catch {}
        }
        for url in old where !kept.contains(url) { try? FileManager.default.removeItem(at: url) }
        files[key] = kept.isEmpty ? nil : kept
    }
    /// The pictures of an expense that another one takes the place of.
    func hand(from old: String, to new: String) {
        let moving = of(old)
        guard !moving.isEmpty, old != new else { return }
        var both = of(new)
        for url in moving {
            let rest = url.lastPathComponent.split(separator: "_", maxSplits: 1).last ?? "", to = folder.appending(path: "\(Self.key(new))_\(rest)")
            if (try? FileManager.default.moveItem(at: url, to: to)) != nil { both.append(to) }
        }
        files[Self.key(old)] = nil; files[Self.key(new)] = both.isEmpty ? nil : both
    }

    // ----- deleting -----
    /// Out of sight at once. Undo can still bring them back until `sweep`.
    func hide(_ id: String) {
        for url in of(id) { try? FileManager.default.moveItem(at: url, to: url.appendingPathExtension(Self.gone)) }
        files[Self.key(id)] = nil
    }
    func bring(_ id: String) {
        let key = Self.key(id), names = ((try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []).filter { $0.hasPrefix("\(key)_") && $0.hasSuffix(".\(Self.gone)") }.sorted()
        let back = names.compactMap { name -> URL? in let to = folder.appending(path: String(name.dropLast(Self.gone.count + 1))); return (try? FileManager.default.moveItem(at: folder.appending(path: name), to: to)) == nil ? nil : to }
        if !back.isEmpty { files[key] = (files[key] ?? []) + back }
    }
    /// Deletes for good what was hidden.
    func sweep() {
        let folder = folder
        Task.detached(priority: .utility) { for name in (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? [] where name.hasSuffix(".\(Self.gone)") { try? FileManager.default.removeItem(at: folder.appending(path: name)) } }
    }
    func removeAll() { try? FileManager.default.removeItem(at: folder); files = [:] }
    /// Pictures whose expense isn't here any more, for example after an older backup was imported.
    func strays(_ entries: [Entry]) -> [String] { files.isEmpty ? [] : { let known = Set(entries.map { Self.key($0.id) }); return files.keys.filter { !known.contains($0) } }() }
    func remove(keys: [String]) { for k in keys { for url in files[k] ?? [] { try? FileManager.default.removeItem(at: url) }; files[k] = nil } }
    nonisolated static func size(_ urls: [URL]) -> Int { urls.reduce(0) { $0 + ((try? $1.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0) } }

    /// The folder: readable only while the iPhone is unlocked, and never part of iCloud Backup.
    nonisolated private static func prepare(_ folder: URL) throws {
        if FileManager.default.fileExists(atPath: folder.path) { return }
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true, attributes: [.protectionKey: FileProtectionType.complete])
        var url = folder, values = URLResourceValues(); values.isExcludedFromBackup = true
        try url.setResourceValues(values)
    }
}

/// Turns what the person picked into small pictures, away from the screen.
enum Picture {
    enum Problem: LocalizedError {
        case unreadable, big
        var errorDescription: String? { switch self { case .unreadable: "Kharchly can't open that file. Choose a picture or a PDF."; case .big: "That file is too big. Choose a smaller picture." } }
    }
    /// Pictures waiting for their expense to be saved.
    static let waiting = URL.temporaryDirectory.appending(path: "New receipts")
    /// Left over from an expense that was never saved.
    static func tidy() { try? FileManager.default.removeItem(at: waiting) }

    static func image(_ data: Data, longest: Int = 2400) throws -> CGImage {
        // Checked before anything is unpacked: a small file can unpack into more than the iPhone's memory.
        guard data.count <= 80_000_000 else { throw Problem.big }
        guard let source = CGImageSourceCreateWithData(data as CFData, [kCGImageSourceShouldCache: false] as CFDictionary), let about = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
              let w = about[kCGImagePropertyPixelWidth] as? Int, let h = about[kCGImagePropertyPixelHeight] as? Int, w > 0, h > 0 else { throw Problem.unreadable }
        guard w <= 30_000, h <= 30_000, w * h <= 64_000_000 else { throw Problem.big }
        guard let small = CGImageSourceCreateThumbnailAtIndex(source, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceShouldCacheImmediately: true, kCGImageSourceThumbnailMaxPixelSize: longest] as CFDictionary) else { throw Problem.unreadable }
        return small
    }
    /// A picture, or the first pages of a PDF.
    static func images(_ data: Data) throws -> [CGImage] {
        guard data.starts(with: Data("%PDF".utf8)) else { return [try image(data)] }
        guard data.count <= 30_000_000 else { throw Problem.big }
        guard let pdf = PDFDocument(data: data), !pdf.isLocked, pdf.pageCount > 0 else { throw Problem.unreadable }
        let pages = (0..<min(3, pdf.pageCount)).compactMap { pdf.page(at: $0)?.thumbnail(of: CGSize(width: 1500, height: 2100), for: .cropBox).cgImage }
        if pages.isEmpty { throw Problem.unreadable }
        return pages
    }
    /// Written anew from the pixels alone, so where and when a photo was taken isn't kept.
    static func keep(_ image: CGImage) throws -> URL {
        for (type, name, quality) in [(UTType.heic, "heic", 0.55), (UTType.jpeg, "jpg", 0.7)] {
            let out = NSMutableData()
            guard let to = CGImageDestinationCreateWithData(out, type.identifier as CFString, 1, nil) else { continue }
            CGImageDestinationAddImage(to, image, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
            guard CGImageDestinationFinalize(to), out.length > 0 else { continue }
            try FileManager.default.createDirectory(at: waiting, withIntermediateDirectories: true, attributes: [.protectionKey: FileProtectionType.complete])
            let url = waiting.appending(path: "\(UUID().uuidString.lowercased()).\(name)")
            try (out as Data).write(to: url, options: [.atomic, .completeFileProtection])
            return url
        }
        throw Problem.unreadable
    }
}
