import Foundation

/// An expense the person adds again and again, ready to be added once more.
struct Memory: Identifiable, Equatable {
    var key: String, note: String, amount: Paise, categoryId: String, mode: Mode, accountId: String?, score: Double
    var id: String { key }

    /// Every expense with one name, the latest first, with its days and times already read.
    struct Past { var key: String, list: [Entry], days: [Int], minutes: [Int?] }
    /// Past expenses by name. Kept between letters, because reading them all is the slow part.
    static func past(_ entries: [Entry], usable: (Entry) -> Bool = { _ in true }) -> [Past] {
        var groups: [String: [Entry]] = [:], keys: [String: String] = [:]
        for e in entries {
            // Recurring expenses add themselves, and a shared one is different every time.
            if e.note.isEmpty || e.recurringId != nil || e.paidBy != nil || !e.shares.isEmpty || !usable(e) { continue }
            let key: String
            if let known = keys[e.note] { key = known } else { key = words(e.note); keys[e.note] = key }
            if !key.isEmpty { groups[key, default: []].append(e) }
        }
        return groups.map { key, group in
            let list = group.stableSorted { a, b in a.date != b.date ? a.date > b.date : a.createdAt > b.createdAt }
            return Past(key: key, list: list, days: list.map { Dates.number($0.date) }, minutes: list.map { $0.time.map(minutes) })
        }
    }
    /// What to offer while adding a new one, the likeliest first.
    /// With nothing typed: the ones added most, and most of all around this time of day. With a note started: the ones whose name begins that way.
    static func recall(_ past: [Past], typed: String, date: ISODate, time: String, most: Int = 6) -> [Memory] {
        let query = words(typed), today = Dates.number(date), now = minutes(time)
        var found: [Memory] = []
        for p in past where query.isEmpty ? p.list.count >= 2 : " \(p.key)".contains(" \(query)") {
            var score = 0.0
            for (day, minute) in zip(p.days, p.minutes) {
                let near = query.isEmpty && minute.map { let gap = abs($0 - now); return min(gap, 1440 - gap) <= 90 } == true
                score += pow(0.5, Double(max(0, today - day)) / 30) * (near ? 3 : 1)
            }
            if !query.isEmpty, p.key.hasPrefix(query) { score *= p.key == query ? 100 : 2 }
            let e = p.list[0]
            found.append(Memory(key: p.key, note: e.note, amount: usual(p.list), categoryId: e.categoryId, mode: e.mode, accountId: e.accountId, score: score))
        }
        return Array(found.sorted { a, b in a.score != b.score ? a.score > b.score : a.key < b.key }.prefix(most))
    }
    static func recall(_ entries: [Entry], typed: String, date: ISODate, time: String, usable: (Entry) -> Bool = { _ in true }, most: Int = 6) -> [Memory] { recall(past(entries, usable: usable), typed: typed, date: date, time: time, most: most) }

    /// The amount paid most often lately. If none stands out, the latest one.
    private static func usual(_ newest: [Entry]) -> Paise {
        let latest = newest.prefix(6).map(\.amount)
        var best = latest[0]
        func times(_ a: Paise) -> Int { latest.filter { $0 == a }.count }
        for a in latest where times(a) > times(best) { best = a }
        return best
    }
    /// Small letters and digits only, for comparing names.
    static func words(_ text: String) -> String {
        var out = "", space = false
        for u in text.lowercased().unicodeScalars {
            switch u.properties.generalCategory {
            case .uppercaseLetter, .lowercaseLetter, .titlecaseLetter, .modifierLetter, .otherLetter, .decimalNumber, .letterNumber, .otherNumber:
                if space && !out.isEmpty { out.unicodeScalars.append(" ") }
                space = false
                out.unicodeScalars.append(u)
            default: space = true
            }
        }
        return out
    }
    private static func minutes(_ t: String) -> Int { (Int(t.prefix(2)) ?? 0) * 60 + (Int(t.suffix(2)) ?? 0) }
}
