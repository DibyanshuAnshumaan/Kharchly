import CommonCrypto
import Foundation

/// Only a salted hash is kept, never the PIN.
struct PinHash: Equatable { var salt: String, hash: String, rounds: Int }
/// Hides the app until the person unlocks it. `after` is how many seconds it can be away before it locks.
struct LockChoice: Equatable { var face = false, pin: PinHash? = nil, after = 0 }

/// The lock keeps people who pick up the phone out of the app. It doesn't encrypt what is stored.
enum Pin {
    static let length = 4
    private static let rounds = 210_000
    private static func hash(_ pin: String, _ salt: Data, _ rounds: Int) -> Data {
        var out = Data(count: 32)
        let count = out.count
        _ = out.withUnsafeMutableBytes { o in salt.withUnsafeBytes { s in
            CCKeyDerivationPBKDF(CCPBKDFAlgorithm(kCCPBKDF2), pin, pin.utf8.count, s.bindMemory(to: UInt8.self).baseAddress, salt.count, CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256), UInt32(rounds), o.bindMemory(to: UInt8.self).baseAddress, count)
        } }
        return out
    }
    static func make(_ pin: String) -> PinHash {
        let salt = Data((0..<16).map { _ in UInt8.random(in: 0...255) }) // the system's own secure numbers
        return PinHash(salt: salt.base64EncodedString(), hash: hash(pin, salt, rounds).base64EncodedString(), rounds: rounds)
    }
    static func matches(_ pin: String, _ kept: PinHash) -> Bool { Data(base64Encoded: kept.salt).map { hash(pin, $0, max(1, min(kept.rounds, 1_000_000))).base64EncodedString() == kept.hash } ?? false }

    /// Seconds to wait after this many wrong PINs in a row.
    static func wait(after wrong: Int) -> Int { wrong < 5 ? 0 : wrong == 5 ? 30 : wrong == 6 ? 60 : 300 }
    struct Tries: Equatable { var wrong = 0, until = Date.distantPast }
    /// Kept outside the app's memory, so closing the app doesn't clear the wait.
    static var tries: Tries {
        get { Tries(wrong: UserDefaults.standard.integer(forKey: "tries"), until: Date(timeIntervalSince1970: UserDefaults.standard.double(forKey: "triesUntil"))) }
        set { UserDefaults.standard.set(newValue.wrong, forKey: "tries"); UserDefaults.standard.set(newValue.until.timeIntervalSince1970, forKey: "triesUntil") }
    }
    static func note(right: Bool, now: Date = Date()) {
        let wrong = right ? 0 : tries.wrong + 1
        tries = right ? Tries() : Tries(wrong: wrong, until: now.addingTimeInterval(Double(wait(after: wrong))))
    }
}
