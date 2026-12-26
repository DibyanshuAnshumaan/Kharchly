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
        var ink: Ink? // only made when there is an amount to look at
        return (ask.results ?? []).compactMap { r in
            guard let read = r.topCandidates(1).first else { return nil }
            let b = r.boundingBox
            return Line(text: mend(read) { if ink == nil { ink = Ink(image) }; return ink }, x: b.minX, y: 1 - b.maxY, width: b.width, height: b.height)
        }
    }
    /// The reader doesn't know the rupee sign well: ₹15 can come back as 515 or 715. So the first mark of every number is looked at again,
    /// and a digit that is really the sign becomes one.
    private static func mend(_ read: VNRecognizedText, _ ink: () -> Ink?) -> String {
        var text = read.string
        let words = text.ranges(of: #/(?:^|(?<=\s))[^\s\d₹]?\d[\d,.]*(?=\s|$)/#).filter { text.distance(from: $0.lowerBound, to: $0.upperBound) > 1 }
        for w in words.reversed() {
            guard let box = (try? read.boundingBox(for: w))??.boundingBox, let ink = ink(), ink.startsWithRupee(box) else { continue }
            text.replaceSubrange(w.lowerBound..<text.index(after: w.lowerBound), with: "₹")
        }
        return text
    }
    /// The picture in grey, to look at the shape of a mark.
    final class Ink {
        private let w: Int, h: Int, grey: [UInt8]
        init?(_ image: CGImage) {
            let w = image.width, h = image.height
            var grey = [UInt8](repeating: 0, count: w * h)
            let drawn = grey.withUnsafeMutableBytes { b -> Bool in
                guard let c = CGContext(data: b.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return false }
                c.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h)); return true
            }
            guard drawn else { return nil }
            self.w = w; self.h = h; self.grey = grey
        }
        /// `box` is where a word is, counted from the bottom left as the reader does.
        func startsWithRupee(_ box: CGRect) -> Bool {
            let tall = box.height * Double(h), pad = Int(tall * 0.12) + 2
            let x0 = max(0, Int(box.minX * Double(w)) - pad), x1 = min(w, Int(box.maxX * Double(w)) + pad), y0 = max(0, Int((1 - box.maxY) * Double(h)) - pad), y1 = min(h, Int((1 - box.minY) * Double(h)) + pad)
            guard x1 - x0 > 8, y1 - y0 > 14 else { return false }
            // Paper is what the edges mostly are. Ink is what is far from it.
            var edge = [Int](repeating: 0, count: 256)
            for x in x0..<x1 { edge[Int(grey[y0 * w + x])] += 1; edge[Int(grey[(y1 - 1) * w + x])] += 1 }
            var seen = 0, paper = 0
            for (v, n) in edge.enumerated() { seen += n; if seen >= x1 - x0 { paper = v; break } }
            var most = 0
            for y in y0..<y1 { for x in x0..<x1 { most = max(most, abs(Int(grey[y * w + x]) - paper)) } }
            guard most >= 60 else { return false }
            func dark(_ x: Int, _ y: Int) -> Bool { abs(Int(grey[y * w + x]) - paper) * 2 > most }
            func column(_ x: Int) -> Bool { (y0..<y1).contains { dark(x, $0) } }
            // The first mark, up to the first empty column. A sliver at the very edge belongs to the word before.
            var from = x0
            if column(from) { while from < x1, column(from) { from += 1 }; if from - x0 > pad { from = x0 } }
            while from < x1, !column(from) { from += 1 }
            var to = from
            while to < x1, column(to) { to += 1 }
            let rows = (y0..<y1).filter { y in (from..<to).contains { dark($0, y) } }
            guard let top = rows.first, let bottom = rows.last, to - from >= 6, bottom - top >= 15 else { return false }
            return Self.isRupee(rows: bottom - top + 1, columns: to - from) { dark(from + $1, top + $0) }
        }
        /// Two bars across the upper half that both begin at the left, and a leg that ends at the right. No digit has that.
        /// The limits come from trying it on the sign and all ten digits in 85 cuts of different fonts, from 20 to 170 points.
        static func isRupee(rows h: Int, columns w: Int, _ dark: (Int, Int) -> Bool) -> Bool {
            let shape = Double(w) / Double(h)
            guard shape > 0.3, shape < 1.1 else { return false }
            let cover = (0..<h).map { y in Double((0..<w).reduce(0) { $0 + (dark(y, $1) ? 1 : 0) }) / Double(w) }
            func place(_ part: Double) -> Int { Int((Double(h) * part).rounded()) }
            func fullest(_ r: Range<Int>) -> Int { r.max { cover[$0] < cover[$1] || (cover[$0] == cover[$1] && $0 > $1) } ?? r.lowerBound }
            let low = Int(Double(h) * 0.17), t = fullest(0..<max(1, place(0.14))), i = fullest(low..<max(low + 1, place(0.46))), first = cover[t], second = cover[i], weaker = min(first, second)
            let between = i > t ? cover[t...i].min() ?? 1 : 1, side = max(1, Int((Double(w) * 0.2).rounded()))
            func inked(_ y: Int, _ xs: Range<Int>) -> Double { Double(xs.reduce(0) { $0 + (dark(y, $1) ? 1 : 0) }) / Double(xs.count) }
            let left = min(inked(t, 0..<side), inked(i, 0..<side)), rights = [inked(t, w - side..<w), inked(i, w - side..<w)]
            if Double(i) <= 0.37 * Double(h), weaker >= 0.85, min(left, rights.min()!) >= 0.7, between <= 0.6 * weaker { return true }
            var sum = 0.0, count = 0.0
            for y in (h - max(1, place(0.1)))..<h { for x in 0..<w where dark(y, x) { sum += Double(x) + 0.5; count += 1 } }
            let lean = count > 0 ? sum / count / Double(w) : 0, below = cover[Int(Double(h) * 0.64)...].max() ?? 1
            return weaker >= 0.6 && between <= 0.75 * weaker && left >= 0.5 && rights.max()! >= 0.5 && below < 0.66 && lean >= 0.52
        }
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
