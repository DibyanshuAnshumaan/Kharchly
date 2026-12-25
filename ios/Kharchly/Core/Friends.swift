import Foundation

/// What friends have paid back lowers what an expense cost. Budgets and graphs use that amount.
enum Friends {
    private struct Debt { var entry: Entry, amount: Paise, left: Paise }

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
}
