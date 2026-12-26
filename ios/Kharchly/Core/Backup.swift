import Foundation

/// The same file as the web app's Export Backup, so it opens in both.
enum Backup {
    static let version = 4
    struct Problem: LocalizedError { var text: String; var errorDescription: String? { text } }
    private struct Header: Decodable { var app: String?, version: Int? }
    private struct File: Codable { var app: String, version: Int, exportedAt: String, every: Int? = nil, data: AppData }
    private struct Body: Decodable { var data: AppData }

    static func make(_ data: AppData, now: Date = Date()) throws -> Data {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        return try encoder.encode(File(app: "kharchly", version: version, exportedAt: ISO8601DateFormatter().string(from: now), data: shared(data)))
    }
    /// The same for Cloud Backup, along with how often it runs, so a new phone carries on the same way.
    static func forCloud(_ data: AppData, every: Int, now: Date = Date()) throws -> Data {
        try JSONEncoder().encode(File(app: "kharchly", version: version, exportedAt: ISO8601DateFormatter().string(from: now), every: every, data: shared(data)))
    }
    /// How often the phone that made a cloud backup sent one.
    static func every(_ file: Data) -> Int? { struct Rhythm: Decodable { var every: Int? }; return (try? JSONDecoder().decode(Rhythm.self, from: file))?.every.flatMap { [1, 7, 14].contains($0) ? $0 : nil } }
    /// Changes whenever something worth backing up again for has. Leaves out what the app remembers by itself.
    static func fingerprint(_ data: AppData) -> String {
        var d = shared(data)
        for key in ["lastBackupAt", "lastMode", "lastAccount"] { d.settings[key] = nil }
        let encoder = JSONEncoder(); encoder.outputFormatting = .sortedKeys
        return (try? encoder.encode(d)).map(Vault.fingerprint) ?? ""
    }
    /// The lock, the recovery code, and what suits only one phone stay out of every backup.
    private static func shared(_ data: AppData) -> AppData {
        var d = data
        d.settings["lock"] = .null; d.settings["cloud"] = .null; d.settings["phone"] = nil
        return d
    }

    /// Reads a chosen file, unless it is far bigger than any backup.
    static func load(_ url: URL) throws -> Data {
        if let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize, size > 60_000_000 { throw Problem(text: "This file is too big to be a Kharchly backup.") }
        return try Data(contentsOf: url)
    }
    /// When a backup was made, if it says so.
    static func made(_ file: Data) -> Date? {
        struct Stamp: Decodable { var exportedAt: String? }
        guard let text = (try? JSONDecoder().decode(Stamp.self, from: file))?.exportedAt else { return nil }
        let plain = ISO8601DateFormatter(), fine = ISO8601DateFormatter(); fine.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return plain.date(from: text) ?? fine.date(from: text)
    }

    /// Checks every record before anything on the phone is touched. One bad record rejects the whole file.
    static func read(_ file: Data) throws -> AppData {
        guard let header = try? JSONDecoder().decode(Header.self, from: file), header.app == "kharchly", let made = header.version else {
            throw Problem(text: "This file isn't a Kharchly backup. Choose the .json file you exported from Settings.")
        }
        guard made <= version else { throw Problem(text: "This backup was made by a newer version of Kharchly. Update the app, then try again.") }
        let data: AppData
        do { data = try JSONDecoder().decode(Body.self, from: file).data } catch { throw damaged(place(error)) }
        var d = shared(clean(data))
        try check(d)
        d.settings.onboarded = true
        return d
    }

    /// Puts right what the web app also puts right: names far too long, and times that aren't times.
    private static func clean(_ given: AppData) -> AppData {
        var d = given
        func cut(_ s: inout String) { if s.utf8.count > 200 { s = String(s.prefix(200)) } }
        for i in d.entries.indices { cut(&d.entries[i].note); if d.entries[i].paidBy == "" { d.entries[i].paidBy = nil }; if d.entries[i].accountId == "" { d.entries[i].accountId = nil }; if d.entries[i].paidBy != nil { d.entries[i].shares = [] } }
        for i in d.flows.indices { cut(&d.flows[i].note); if let t = d.flows[i].time, !Dates.isTime(t) { d.flows[i].time = nil }; if d.flows[i].from == "" { d.flows[i].from = nil }; if d.flows[i].to == "" { d.flows[i].to = nil }; if d.flows[i].personId == "" { d.flows[i].personId = nil } }
        for i in d.categories.indices { cut(&d.categories[i].name) }
        for i in d.accounts.indices { cut(&d.accounts[i].name) }
        for i in d.people.indices { cut(&d.people[i].name) }
        for i in d.goals.indices { cut(&d.goals[i].name) }
        for i in d.recurring.indices { cut(&d.recurring[i].name) }
        return d
    }
    private static func damaged(_ what: String) -> Problem { Problem(text: "This backup is damaged (\(what)), so nothing was imported. Try another copy.") }
    private static func place(_ error: Error) -> String {
        guard let e = error as? DecodingError else { return "unreadable" }
        let path: [CodingKey]
        switch e {
        case .typeMismatch(_, let c), .valueNotFound(_, let c), .dataCorrupted(let c): path = c.codingPath
        case .keyNotFound(let k, let c): path = c.codingPath + [k]
        @unknown default: path = []
        }
        return path.dropFirst().map { $0.intValue.map { String($0 + 1) } ?? $0.stringValue }.joined(separator: " ")
    }
    private static func check(_ d: AppData) throws {
        func day(_ date: ISODate, _ what: String) throws { guard Dates.isDate(date), date < "2200" else { throw damaged(what) } }
        // A huge amount would overflow a sum.
        func money(_ n: Paise, _ what: String) throws { guard n > 0, n <= 1_000_000_000_000 else { throw damaged(what) } }
        func unique(_ ids: [String], _ what: String) throws { guard Set(ids).count == ids.count, !ids.contains("") else { throw damaged(what) } }
        try unique(d.categories.map(\.id), "categories"); try unique(d.accounts.map(\.id), "accounts"); try unique(d.entries.map(\.id), "expenses")
        try unique(d.recurring.map(\.id), "recurring expenses"); try unique(d.flows.map(\.id), "money in"); try unique(d.people.map(\.id), "friends"); try unique(d.goals.map(\.id), "goals")
        for b in d.settings.budgets + d.categories.flatMap(\.limits) { guard Dates.isDate("\(b.from)-01"), abs(b.amount) <= 1_000_000_000_000 else { throw damaged("budget") } }
        func opening(_ o: Opening, _ what: String) throws { try day(o.date, what); guard Dates.isTime(o.time), abs(o.amount) <= 1_000_000_000_000 else { throw damaged(what) } }
        for (i, a) in d.accounts.enumerated() {
            if let o = a.opening { try opening(o, "account \(i + 1)") }
            if let limit = a.card?.limit { try money(limit, "account \(i + 1)") }
        }
        if let raw = d.settings["cashOpening"], raw != .null { guard let o = Opening(raw) else { throw damaged("cash balance") }; try opening(o, "cash balance") }
        for (i, e) in d.entries.enumerated() {
            let what = "expense \(i + 1)"
            try money(e.amount, what); try day(e.date, what)
            for s in e.shares { try money(s.amount, what) }
            if let l = e.link { try day(l.due, what); try day(l.before.start, what); try day(l.after.start, what) }
        }
        var coming = 0
        for (i, r) in d.recurring.enumerated() {
            let what = "recurring expense \(i + 1)"
            // A made-up file with a date far away, or a rhythm of nothing, would keep the app counting for ever.
            try money(r.amount, what); try day(r.start, what); if let p = r.processedThrough { try day(p, what) }
            let most = switch r.rhythm.unit { case .days: 3650; case .week: 520; case .month: 120; case .year: 10 }
            guard (1...most).contains(r.rhythm.every) else { throw damaged(what) }
            if !r.paused { coming += max(0, Dates.gap(Bills.later(r.processedThrough, r.start), Dates.today())) / (r.rhythm.every * (r.rhythm.unit == .days ? 1 : r.rhythm.unit == .week ? 7 : 28)) }
        }
        // Real bills left alone for years come to a few hundred. Millions would fill the iPhone.
        guard coming <= 20_000 else { throw damaged("recurring expenses") }
        // Everything together has to fit in a number, or adding it up would stop the app.
        let whole = d.entries.reduce(0.0) { $0 + Double($1.amount) + $1.shares.reduce(0.0) { $0 + Double($1.amount) } } + d.flows.reduce(0.0) { $0 + Double($1.amount) } + d.goals.reduce(0.0) { $0 + $1.moves.reduce(0.0) { $0 + abs(Double($1.amount)) } }
        guard whole <= 9e15 else { throw damaged("amounts") }
        for (i, g) in d.goals.enumerated() { try money(g.target, "goal \(i + 1)"); for m in g.moves { try day(m.date, "goal \(i + 1)"); guard abs(m.amount) <= 1_000_000_000_000 else { throw damaged("goal \(i + 1)") } } }
        for (i, f) in d.flows.enumerated() {
            let what = "money in \(i + 1)"
            try money(f.amount, what); try day(f.date, what)
            guard f.to != nil || (f.from != nil && f.personId != nil) else { throw damaged(what) } // only money for a friend leaves for good
        }
    }
}
