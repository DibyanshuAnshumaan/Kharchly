import CoreGraphics
import Foundation
import Vision

/// Reads a payment screenshot or a shop's receipt. All of it happens on the iPhone, and only what fills the form is kept.
enum Reader {
    /// One line of text and where it is, from 0 to 1, counted from the top left.
    struct Line: Equatable { var text: String, x: Double, y: Double, width: Double, height: Double; var middle: Double { y + height / 2 } }
    struct Found: Equatable {
        enum Trouble: Equatable { case failed, received }
        var amount: Paise? = nil, name = "", date: ISODate? = nil, time: String? = nil, trouble: Trouble? = nil
    }

    static func lines(_ image: CGImage) -> [Line] {
        let ask = VNRecognizeTextRequest()
        ask.recognitionLevel = .accurate; ask.usesLanguageCorrection = false; ask.recognitionLanguages = ["en-US"]
        try? VNImageRequestHandler(cgImage: image).perform([ask])
        return (ask.results ?? []).compactMap { r in r.topCandidates(1).first.map { let b = r.boundingBox; return Line(text: $0.string, x: b.minX, y: 1 - b.maxY, width: b.width, height: b.height) } }
    }
    static func read(_ image: CGImage, today: ISODate) -> Found { read(lines(image), today: today) }

    static func read(_ given: [Line], today: ISODate) -> Found {
        let lines = given.sorted { $0.y < $1.y }, all = lines.map(\.text).joined(separator: "\n").lowercased()
        var out = Found()
        // A shop's receipt can say "paid by UPI" too.
        let paper = all.contains(one: ["gst", "subtotal", "sub total", "grand total", "bill no", "invoice", "cash memo", "qty", "tax "])
        let payment = !paper && all.contains(one: ["upi", "paid to", "payment successful", "payment to", "transaction id", "utr", "google pay", "phonepe", "paytm", "money sent", "sent to", "debited from", "transferred to"])
        if all.contains(one: ["payment failed", "transaction failed", "payment declined", "payment unsuccessful", "couldn't be completed", "failed on"]) { out.trouble = .failed }
        else if all.contains(one: ["received from", "you received", "money received", "credited to your"]) && !all.contains(one: ["paid to", "sent to", "money sent"]) { out.trouble = .received }
        out.amount = payment ? paid(lines) ?? total(lines) : total(lines) ?? paid(lines)
        out.name = payment ? payee(lines) : shop(lines)
        (out.date, out.time) = when(lines, today: today)
        return out
    }

    // ----- the amount -----
    private static let number = #"(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)"#
    static func money(_ text: String, sign: Bool) -> Paise? {
        // The rupee sign is read in different ways: as itself, or as a letter that looks like it.
        let pattern = sign ? #"(?:₹|(?<![a-z])(?:rs\.?|inr))\s*"# + number : #"(?<![\d:/.-])"# + number + #"(?!\s*%|[\d:/-])"#
        guard let m = text.lowercased().last(of: pattern) else { return nil }
        let parts = m.replacing(",", with: "").split(separator: ".", omittingEmptySubsequences: false)
        guard let whole = Int(parts[0]), whole <= 10_000_000 else { return nil }
        let rest = parts.count > 1 ? Int((parts[1] + "0").prefix(2)) ?? 0 : 0, sum = whole * 100 + rest
        return sum > 0 ? sum : nil
    }
    /// A payment app writes the amount far bigger than anything else.
    private static func paid(_ lines: [Line]) -> Paise? {
        let some = lines.filter { l in money(l.text, sign: true) != nil && !l.text.lowercased().contains(one: ["balance", "cashback", "reward", "won", "off", "save"]) }
        if let big = some.max(by: { $0.height < $1.height }) { return money(big.text, sign: true) }
        // The sign was read as something else, or not at all: only a line that is nothing but an amount, and bigger than its surroundings.
        let usual = lines.map(\.height).sorted()[safe: lines.count / 2] ?? 0
        return lines.filter { $0.height > usual * 1.6 && $0.text.last(of: #"^\D{0,2}"# + number + #"$"#) != nil }.max { $0.height < $1.height }.flatMap { l in l.text.last(of: #"^\D{0,2}"# + number + #"$"#).flatMap { money($0, sign: false) } }
    }
    /// The line that names the total, and the number on it or beside it.
    private static func total(_ lines: [Line]) -> Paise? {
        let names = [#"grand total"#, #"(?:net|total) (?:amount |amt )?payable"#, #"amount (?:payable|paid|due)|bill amount|net amount|net amt|total amount|total paid|you paid|order total|bill total"#, #"^total\b(?! (?:qty|items?|savings?|discount|tax|gst))"#, #"\btotal\b(?! (?:qty|items?|savings?|discount|tax|gst))"#]
        for name in names {
            for l in lines.reversed() where l.text.lowercased().range(of: name, options: .regularExpression) != nil && l.text.lowercased().range(of: #"sub.?total"#, options: .regularExpression) == nil {
                if let here = money(l.text, sign: false) { return here }
                let beside = lines.filter { $0 != l && $0.x > l.x && abs($0.middle - l.middle) < max(l.height, $0.height) * 0.7 }.max { $0.x < $1.x }
                if let beside, let there = money(beside.text, sign: false) { return there }
            }
        }
        return nil
    }

    // ----- who was paid -----
    private static let notNames = #"\b(?:gst\w*|invoice|receipt|bill|tax|phone|ph|tel|mob\w*|date|time|memo|welcome|thanks?|order|token|table|copy|original|estimate)\b|₹|www|http"#
    private static func payee(_ lines: [Line]) -> String {
        for (i, l) in lines.enumerated() {
            let t = l.text.trimmingCharacters(in: .whitespaces)
            guard let r = t.range(of: #"^(?:paid to|payment to|sent to|money sent to|transferred to|banking name|to)\b\s*:?\s*"#, options: [.regularExpression, .caseInsensitive]) else { continue }
            if let name = tidy(String(t[r.upperBound...])) { return name }
            // The name can be on the next line instead.
            for n in lines[(i + 1)...].prefix(2) { if let name = tidy(n.text.replacingOccurrences(of: #"(?i)(?:₹|\brs\.?|\binr)\s*[\d,.]+"#, with: "", options: .regularExpression)) { return name } }
        }
        return ""
    }
    /// A receipt begins with the shop's name.
    private static func shop(_ lines: [Line]) -> String {
        for l in lines.prefix(5) where l.text.range(of: notNames, options: [.regularExpression, .caseInsensitive]) == nil { if let name = tidy(l.text) { return name } }
        return ""
    }
    private static func tidy(_ text: String) -> String? {
        var t = text
        if let at = t.firstIndex(of: "@") { t = String(t[..<at]) }
        t = t.replacing(#/(?i)\b(?:pvt|private|ltd|limited|llp|india)\b\.?/#, with: "").replacing(#/[^\p{L}\p{N}&' .-]/#, with: " ").replacing(#/\s+/#, with: " ").trimmingCharacters(in: .init(charactersIn: " .-&'"))
        let letters = t.filter(\.isLetter).count, digits = t.filter(\.isNumber).count
        guard letters >= 3, digits <= letters / 2 else { return nil }
        // Names in capitals read better written normally.
        if t == t.uppercased() || t == t.lowercased() { t = t.split(separator: " ").map { $0.count <= 3 && $0 == $0.uppercased() && !$0.contains(where: "AEIOU".contains) ? String($0) : $0.prefix(1).uppercased() + $0.dropFirst().lowercased() }.joined(separator: " ") }
        return String(t.prefix(40)).trimmingCharacters(in: .whitespaces)
    }

    // ----- when -----
    private static func when(_ lines: [Line], today: ISODate) -> (ISODate?, String?) {
        var day: ISODate?, clock: String?
        for l in lines {
            let t = l.text.lowercased().replacing(#/[•·|]/#, with: " ")
            if day == nil { day = date(t, today) }
            // Only a time next to the date counts, so the clock at the top of a screenshot isn't taken for it.
            if clock == nil, day != nil, let m = t.firstMatch(of: #/\b(\d{1,2})[:.](\d{2})(?::\d{2})?\s*([ap])\.?\s?m\b/#), let h = Int(m.1), let min = Int(m.2), (1...12).contains(h), min < 60 {
                clock = Self.two(h % 12 + (m.3 == "p" ? 12 : 0), min)
            } else if clock == nil, day != nil, let m = t.firstMatch(of: #/\b([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?\b/#), let h = Int(m.1), let min = Int(m.2) { clock = Self.two(h, min) }
        }
        return (day, day == nil ? nil : clock)
    }
    private static func two(_ h: Int, _ m: Int) -> String { "\(h < 10 ? "0" : "")\(h):\(m < 10 ? "0" : "")\(m)" }
    /// 27 Dec 2026, Dec 27, 2026, or 27/12/26. Never after today, and never older than two years.
    private static func date(_ t: String, _ today: ISODate) -> ISODate? {
        let months = Dates.months.map { $0.prefix(3).lowercased() }
        func made(_ y: Int?, _ m: Int?, _ d: Int?) -> ISODate? {
            guard let m, let d, (1...12).contains(m), d >= 1 else { return nil }
            let this = Dates.parts(today).y
            for year in y.map({ [$0 < 100 ? 2000 + $0 : $0] }) ?? [this, this - 1] where d <= Dates.daysIn(year, m) { let out = Dates.make(year, m, d); if out <= today, Dates.gap(out, today) <= 731 { return out } }
            return nil
        }
        func month(_ s: Substring) -> Int? { months.firstIndex(of: String(s.prefix(3))).map { $0 + 1 } }
        if let m = t.firstMatch(of: #/\b(\d{1,2})(?:st|nd|rd|th)?[ -]?(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?![a-z])[ ,'-]*(\d{4}|\d{2}(?![:\d]))?/#), let n = month(m.2) { return made(m.3.flatMap { Int($0) }, n, Int(m.1)) }
        if let m = t.firstMatch(of: #/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?![a-z])\.? ?(\d{1,2})(?:st|nd|rd|th)?,? ?(\d{4})?/#), let n = month(m.1) { return made(m.3.flatMap { Int($0) }, n, Int(m.2)) }
        if let m = t.firstMatch(of: #/\b(\d{4})-(\d{2})-(\d{2})\b/#) { return made(Int(m.1), Int(m.2), Int(m.3)) }
        if let m = t.firstMatch(of: #/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4}|\d{2})\b/#) { return made(Int(m.3), Int(m.2), Int(m.1)) }
        return nil
    }
}

private extension String {
    func contains(one list: [String]) -> Bool { list.contains { self.contains($0) } }
    /// The last match, or its first group.
    func last(of pattern: String) -> String? {
        guard let r = try? NSRegularExpression(pattern: pattern, options: .caseInsensitive), let m = r.matches(in: self, range: NSRange(startIndex..., in: self)).last else { return nil }
        return Range(m.range(at: m.numberOfRanges > 1 ? 1 : 0), in: self).map { String(self[$0]) }
    }
}
private extension Array { subscript(safe i: Int) -> Element? { indices.contains(i) ? self[i] : nil } }
