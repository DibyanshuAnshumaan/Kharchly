import Foundation

/// What friends have paid back lowers what an expense cost. Budgets and graphs use that amount.
enum Friends {
    /// How much of each expense friends have paid back, in money or by paying for something else. The oldest share is settled first.
    static func paidBack(_ entries: [Entry], _ flows: [Flow]) -> [String: Paise] {
        guard flows.contains(where: { $0.personId != nil }) || entries.contains(where: { $0.paidBy != nil }) else { return [:] }
        var theirs: [String: [Debt]] = [:], covered: [String: Paise] = [:]
        for e in entries {
            if let friend = e.paidBy { covered[friend, default: 0] += e.amount }
            for s in e.shares { theirs[s.personId, default: []].append(Debt(entry: e, amount: s.amount, left: s.amount)) }
        }
        for f in flows { if let friend = f.personId { covered[friend, default: 0] += f.to == nil ? -f.amount : f.amount } }
        var back: [String: Paise] = [:]
        for (friend, debts) in theirs {
            var money = covered[friend] ?? 0
            for d in debts.stableSorted({ a, b in older(a.entry, b.entry) }) {
                let used = min(max(0, money), d.left)
                money -= used
                if used > 0 { back[d.entry.id, default: 0] += used }
            }
        }
        return back
    }
    static func costs(_ entries: [Entry], _ back: [String: Paise]) -> [Entry] {
        back.isEmpty ? entries : entries.map { e in guard let paid = back[e.id] else { return e }; var x = e; x.amount -= paid; return x }
    }
    private static func older(_ a: Entry, _ b: Entry) -> Bool {
        if a.date != b.date { return a.date < b.date }
        let x = a.time ?? "", y = b.time ?? ""
        return x != y ? x < y : a.createdAt < b.createdAt
    }

    // ----- splitting an expense -----
    /// Who is in, and any amounts typed by hand. The rest is shared equally.
    struct Split: Equatable {
        struct Part: Equatable, Identifiable { var id: String, fixed: Paise? }
        var me = true, people: [Part] = []
        func part(_ id: String) -> Part? { people.first { $0.id == id } }
    }
    /// What each friend owes, or nothing when the typed amounts don't fit. Paise that don't divide stay with the person who paid.
    static func shares(_ amount: Paise, _ split: Split) -> [Share]? {
        let rest = amount - split.people.reduce(0) { $0 + ($1.fixed ?? 0) }, equal = split.people.filter { $0.fixed == nil }.count
        if rest < 0 { return nil }
        let heads = equal + (split.me ? 1 : 0), each = heads > 0 ? rest / heads : 0
        var over = split.me ? 0 : rest - each * heads // nobody left to take the odd paise, so the first friends do
        if equal > 0 && each == 0 { return nil }
        return split.people.map { p in
            if let fixed = p.fixed { return Share(personId: p.id, amount: fixed) }
            defer { over -= 1 }
            return Share(personId: p.id, amount: each + (over > 0 ? 1 : 0))
        }
    }
    /// The split that gives these shares, so an old expense opens the way it was made.
    static func split(_ amount: Paise, _ made: [Share]) -> Split {
        if made.isEmpty { return Split() }
        for me in [true, false] {
            let s = Split(me: me, people: made.map { .init(id: $0.personId, fixed: nil) })
            if shares(amount, s) == made { return s }
        }
        return Split(me: true, people: made.map { .init(id: $0.personId, fixed: $0.amount) })
    }

    // ----- where you stand with everyone -----
    /// One share of one expense, and how much of it is still open.
    struct Debt { var entry: Entry, amount: Paise, left: Paise }
    struct Tab {
        /// One amount for everything between the two: above zero they owe you, below zero you owe them.
        var net: Paise = 0
        /// Their shares of what you paid, and yours of what they paid.
        var theirs: [Debt] = [], yours: [Debt] = []
        /// Money that has changed hands, either way.
        var paid: [Flow] = []
    }
    private static func settle(_ debts: [Debt], _ money: Paise) -> [Debt] {
        var money = money
        return debts.stableSorted { older($0.entry, $1.entry) }.map { d in var d = d; let used = min(max(0, money), d.left); d.left -= used; money -= used; return d }
    }
    /// What one side pays, or has already covered for the other, settles the other side's oldest share first.
    static func tabs(_ entries: [Entry], _ flows: [Flow]) -> [String: Tab] {
        var all: [String: Tab] = [:]
        for e in entries {
            if let friend = e.paidBy { all[friend, default: Tab()].yours.append(Debt(entry: e, amount: e.amount, left: e.amount)) }
            for s in e.shares { all[s.personId, default: Tab()].theirs.append(Debt(entry: e, amount: s.amount, left: s.amount)) }
        }
        for f in flows { if let friend = f.personId { all[friend, default: Tab()].paid.append(f) } }
        return all.mapValues { t in
            var t = t
            let got = t.paid.reduce(0) { $0 + ($1.to == nil ? -$1.amount : $1.amount) } // from them, less what went to them
            let owedToYou = t.theirs.reduce(0) { $0 + $1.amount }, owedToThem = t.yours.reduce(0) { $0 + $1.amount }
            t.net = owedToYou - owedToThem - got
            t.theirs = settle(t.theirs, owedToThem + got); t.yours = settle(t.yours, owedToYou - got)
            return t
        }
    }
}
