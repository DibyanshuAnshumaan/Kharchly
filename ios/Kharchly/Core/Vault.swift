import CryptoKit
import Foundation

/// Cloud Backup on this phone. The code opens the backups, so it never goes into one.
struct CloudPlan: Equatable {
    var code: String, every: Int
    /// When it was turned on, and when the newest backup was made. In milliseconds, like everything the web app stores.
    var since: Int, last: Int? = nil
    /// Fingerprint of what that backup held, to see whether anything has changed.
    var print: String?

    private func days(since at: Int, _ today: ISODate) -> Int { Dates.gap(Dates.today(Date(timeIntervalSince1970: Double(at) / 1000)), today) }
    /// Counted in calendar days, so Daily means the first time the app is opened that day. A phone whose clock was set back is due too.
    func isDue(_ today: ISODate) -> Bool { guard let last else { return true }; let n = days(since: last, today); return n < 0 || n >= every }
    /// Long enough without a backup to tell the person.
    func isLate(_ today: ISODate) -> Bool { last.map { days(since: $0, today) >= every + 3 } ?? (days(since: since, today) >= 3) }
    /// The server forgets backups nobody has touched for two years, so an unchanged one is sent again twice a year.
    func isOld(_ today: ISODate) -> Bool { last.map { days(since: $0, today) >= 180 } ?? true }
}

/// End-to-end encrypted backups, the same as the web app's, so one code works in both. Everything here happens on the phone: the server
/// only ever receives a random-looking address, a proof of ownership, and text that can't be read without the recovery code.
enum Vault {
    // No I, L, O or U, so a code can be read out loud and copied by hand.
    private static let letters = Array("0123456789ABCDEFGHJKMNPQRSTVWXYZ")
    private static let length = 26 // 130 random bits
    private static func hex(_ d: some Sequence<UInt8>) -> String { d.map { String(format: "%02x", $0) }.joined() }
    static func fingerprint(_ d: Data) -> String { hex(SHA256.hash(data: d)) }

    private static func check(_ code: String) -> String { let h = Array(SHA256.hash(data: Data("kharchly-code|\(code)".utf8))); return String([letters[Int(h[0] & 31)], letters[Int(h[1] & 31)]]) }
    /// 26 random letters and digits, and two more that catch typing mistakes.
    static func newCode() -> String { let code = String((0..<length).map { _ in letters[Int.random(in: 0..<32)] }); return code + check(code) }
    static func show(_ code: String) -> String { let c = Array(code); return stride(from: 0, to: c.count, by: 4).map { String(c[$0..<min($0 + 4, c.count)]) }.joined(separator: "-") }
    /// Forgives spaces, dashes, small letters, and the usual mix-ups of O and 0, and I, L and 1. Empty when it isn't a whole, correct code.
    static func read(_ typed: String) -> String? {
        let code = String(typed.uppercased().compactMap { c -> Character? in
            switch c { case "O": "0"; case "I", "L": "1"; case "-", "–", "—": nil; default: c.isWhitespace ? nil : c }
        })
        guard code.count == length + 2, code.allSatisfy(letters.contains) else { return nil }
        return check(String(code.prefix(length))) == code.suffix(2) ? code : nil
    }

    /// Three separate keys from one code. Knowing the first two, as the server does, says nothing about the third.
    struct Keys { var vault: String, token: String, lock: SymmetricKey }
    static func keys(_ code: String) -> Keys {
        func derive(_ info: String, _ bytes: Int) -> SymmetricKey { HKDF<SHA256>.deriveKey(inputKeyMaterial: SymmetricKey(data: Data(code.utf8)), salt: Data("kharchly-cloud-backup".utf8), info: Data(info.utf8), outputByteCount: bytes) }
        func text(_ k: SymmetricKey) -> String { k.withUnsafeBytes { hex($0) } }
        return Keys(vault: text(derive("address", 16)), token: text(derive("ownership", 32)), lock: derive("contents", 32))
    }

    private static let form = "k1."
    /// The address is sealed in too, so a backup can't be passed off as someone else's.
    private static func label(_ keys: Keys) -> Data { Data("\(form)\(keys.vault)".utf8) }
    struct Unreadable: Error {}
    static func seal(_ plain: Data, _ keys: Keys) throws -> String {
        let box = try AES.GCM.seal(Gzip.pack(plain), using: keys.lock, authenticating: label(keys))
        guard let all = box.combined else { throw Unreadable() }
        return form + all.base64EncodedString()
    }
    /// Fails when the code is wrong or even one letter has changed.
    static func unseal(_ text: String, _ keys: Keys) throws -> Data {
        guard text.hasPrefix(form), let all = Data(base64Encoded: String(text.dropFirst(form.count))) else { throw Unreadable() }
        return try Gzip.unpack(AES.GCM.open(AES.GCM.SealedBox(combined: all), using: keys.lock, authenticating: label(keys)))
    }
}

/// The common gzip wrapping round Apple's own compression, which leaves it out.
enum Gzip {
    private static let table: [UInt32] = (0..<256).map { n in (0..<8).reduce(UInt32(n)) { c, _ in c & 1 == 1 ? 0xEDB8_8320 ^ (c >> 1) : c >> 1 } }
    static func crc(_ d: Data) -> UInt32 { ~d.reduce(~UInt32(0)) { table[Int(($0 ^ UInt32($1)) & 0xFF)] ^ ($0 >> 8) } }
    private static func bytes(_ n: UInt32) -> [UInt8] { (0..<4).map { UInt8(n >> ($0 * 8) & 0xFF) } }
    static func pack(_ d: Data) throws -> Data {
        Data([0x1F, 0x8B, 8, 0, 0, 0, 0, 0, 0, 0x13]) + (try (d as NSData).compressed(using: .zlib) as Data) + Data(bytes(crc(d)) + bytes(UInt32(truncatingIfNeeded: d.count)))
    }
    static func unpack(_ given: Data) throws -> Data {
        let d = [UInt8](given)
        guard d.count > 18, d[0] == 0x1F, d[1] == 0x8B, d[2] == 8 else { throw Vault.Unreadable() }
        // Optional parts of the header: extra data, a name, a comment, a checksum.
        var at = 10
        if d[3] & 4 != 0 { at += 2 + Int(d[at]) + Int(d[at + 1]) << 8 }
        for flag in [UInt8(8), 16] where d[3] & flag != 0 { while at < d.count, d[at] != 0 { at += 1 }; at += 1 }
        if d[3] & 2 != 0 { at += 2 }
        guard at < d.count - 8 else { throw Vault.Unreadable() }
        let out = try (Data(d[at..<(d.count - 8)]) as NSData).decompressed(using: .zlib) as Data
        guard bytes(crc(out)) == Array(d[(d.count - 8)..<(d.count - 4)]) else { throw Vault.Unreadable() }
        return out
    }
}

/// The server never sends anyone elsewhere. So the proof of ownership isn't handed on to another address either.
private final class StayPut: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest) async -> URLRequest? { nil }
}

/// Talks to the backup server.
struct CloudServer {
    enum Trouble: Error, Equatable { case offline, missing, big, busy, full, server }
    struct Stored: Codable, Equatable, Identifiable { var at: Int, size: Int; var id: Int { at } }
    private struct Made: Decodable { var at: Int }
    private struct List: Decodable { var backups: [Stored] }

    static let address = "https://kharchly-backup.kharchly.workers.dev"
    /// The server answers only to Kharchly, and knows it by the web app's address.
    static let origin = "https://dibyanshuanshumaan.github.io"
    var session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.timeoutIntervalForRequest = 40; c.httpShouldSetCookies = false; c.urlCache = nil; c.waitsForConnectivity = false
        return URLSession(configuration: c)
    }()

    private func ask(_ keys: Vault.Keys, _ method: String, _ path: String = "", body: String? = nil) async throws -> Data {
        var r = URLRequest(url: URL(string: "\(Self.address)/v1/\(keys.vault)\(path)")!)
        r.httpMethod = method
        r.setValue("Bearer \(keys.token)", forHTTPHeaderField: "authorization"); r.setValue(Self.origin, forHTTPHeaderField: "origin")
        if let body { r.httpBody = Data(body.utf8); r.setValue("text/plain", forHTTPHeaderField: "content-type") }
        let got: (Data, URLResponse)
        do { got = try await session.data(for: r, delegate: StayPut()) } catch { throw Trouble.offline }
        switch (got.1 as? HTTPURLResponse)?.statusCode ?? 0 {
        case 200..<300: return got.0
        case 404: throw Trouble.missing
        case 413: throw Trouble.big
        case 429: throw Trouble.busy
        case 507: throw Trouble.full
        default: throw Trouble.server
        }
    }
    func upload(_ keys: Vault.Keys, _ plain: Data) async throws -> Int { try JSONDecoder().decode(Made.self, from: await ask(keys, "PUT", body: Vault.seal(plain, keys))).at }
    func list(_ keys: Vault.Keys) async throws -> [Stored] { try JSONDecoder().decode(List.self, from: await ask(keys, "GET")).backups }
    func download(_ keys: Vault.Keys, _ at: Int) async throws -> Data { try Vault.unseal(String(decoding: await ask(keys, "GET", "/\(at)"), as: UTF8.self), keys) }
    /// Deleting something that's already gone counts as done.
    func removeAll(_ keys: Vault.Keys) async throws { do { _ = try await ask(keys, "DELETE") } catch Trouble.missing {} }
}
