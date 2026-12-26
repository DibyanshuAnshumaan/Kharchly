import Foundation

/// Every amount is a whole number of paise, so sums are always exact.
typealias Paise = Int

enum PadKey: Hashable { case digit(Int), dot, back }

enum Money {
    static let maxRupeeDigits = 8 // up to ₹9,99,99,999

    /// "1234567" becomes "12,34,567"
    static func group(_ digits: String) -> String {
        let d = Array(digits.utf8), head = d.count - 3
        guard head > 0 else { return digits }
        var out: [UInt8] = []; out.reserveCapacity(d.count + 4)
        for (i, c) in d.enumerated() {
            if i > 0, i == head || (i < head && (head - i) % 2 == 0) { out.append(44) } // a comma
            out.append(c)
        }
        return String(decoding: out, as: UTF8.self)
    }

    /// ₹1,23,456, with paise only when there are any.
    static func inr(_ paise: Paise) -> String {
        let size = abs(paise), rest = size % 100
        return (paise < 0 ? "−" : "") + "₹" + group(String(size / 100)) + (rest > 0 ? "." + two(rest) : "")
    }

    /// What has been typed so far, with commas. Keeps a trailing dot.
    static func shown(_ raw: String) -> String {
        let (whole, part) = split(raw)
        return group(whole.isEmpty ? "0" : whole) + (part.map { "." + $0 } ?? "")
    }
    static func paise(_ raw: String) -> Paise {
        let (whole, part) = split(raw)
        return (Int(whole) ?? 0) * 100 + (Int(String(((part ?? "") + "00").prefix(2))) ?? 0)
    }
    static func raw(_ paise: Paise) -> String {
        guard paise != 0 else { return "" }
        let rest = paise % 100
        return String(paise / 100) + (rest > 0 ? "." + two(rest) : "")
    }

    /// Turns anything typed or pasted into a clean amount: digits, one dot, two decimals.
    static func clean(_ text: String) -> String {
        let kept = text.filter { ($0 >= "0" && $0 <= "9") || $0 == "." }
        let (first, part) = split(kept)
        var whole = first
        while whole.count > 1, whole.hasPrefix("0") { whole.removeFirst() }
        whole = String(whole.prefix(maxRupeeDigits))
        guard let part else { return whole }
        return (whole.isEmpty ? "0" : whole) + "." + part.filter { $0 != "." }.prefix(2)
    }
    static func press(_ raw: String, _ key: PadKey) -> String {
        switch key {
        case .back: return raw == "0." ? "" : String(raw.dropLast())
        case .dot: return raw.contains(".") ? raw : clean(raw + ".")
        case .digit(let n):
            let (whole, part) = split(raw)
            return part == nil && whole.count >= maxRupeeDigits ? raw : clean(raw + String(n))
        }
    }

    /// Everything before the first dot, and everything after it if there is one.
    private static func split(_ raw: String) -> (String, String?) {
        guard let dot = raw.firstIndex(of: ".") else { return (raw, nil) }
        return (String(raw[..<dot]), String(raw[raw.index(after: dot)...]))
    }
    private static func two(_ n: Int) -> String { n < 10 ? "0\(n)" : String(n) }

    /// ₹950, ₹13.9K, ₹1.2L, ₹3Cr. For tight spots, such as a graph or the Lock Screen.
    static func short(_ paise: Paise) -> String {
        let r = Double((Double(paise) / 100).rounded())
        func cut(_ n: Double) -> String { let x = n >= 100 ? n.rounded() : (n * 10).rounded() / 10; return x == x.rounded() ? String(Int(x)) : String(x) }
        if r >= 9_995_000 { return "₹\(cut(r / 10_000_000))Cr" }
        if r >= 99_950 { return "₹\(cut(r / 100_000))L" }
        return r >= 1000 ? "₹\(cut(r / 1000))K" : "₹\(Int(r))"
    }
}
