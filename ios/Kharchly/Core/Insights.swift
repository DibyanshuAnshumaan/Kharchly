import Foundation

/// What the graphs show.
enum Insights {
    struct Part: Equatable, Identifiable { var categoryId: String, amount: Paise; var id: String { categoryId } }
    /// Spending in each category, the most first.
    static func byCategory(_ entries: [Entry]) -> [Part] {
        var sums: [Part] = [], at: [String: Int] = [:]
        for e in entries { if let i = at[e.categoryId] { sums[i].amount += e.amount } else { at[e.categoryId] = sums.count; sums.append(Part(categoryId: e.categoryId, amount: e.amount)) } }
        return sums.filter { $0.amount > 0 }.stableSorted { $0.amount > $1.amount }
    }
    struct Slice: Equatable, Identifiable { var categoryId: String?; var amount: Paise; var id: String { categoryId ?? "" } }
    /// The parts of a ring: the biggest categories, and everything else together.
    static func slices(_ entries: [Entry], most: Int = 6) -> [Slice] {
        let rows = byCategory(entries), top = rows.count > most ? Array(rows.prefix(most - 1)) : rows
        let rest = rows.dropFirst(top.count).reduce(0) { $0 + $1.amount }
        return top.map { Slice(categoryId: $0.categoryId, amount: $0.amount) } + (rest > 0 ? [Slice(categoryId: nil, amount: rest)] : [])
    }
    struct Month: Equatable, Identifiable { var month: MonthKey, amount: Paise; var id: String { month } }
    static func monthly(_ entries: [Entry], last: MonthKey, count: Int = 6) -> [Month] {
        var sums: [MonthKey: Paise] = [:]
        for e in entries { sums[Dates.month(e.date), default: 0] += e.amount }
        return (0..<count).map { i in let m = Dates.shift(last, i - count + 1); return Month(month: m, amount: sums[m] ?? 0) }
    }
    struct Way: Equatable, Identifiable { var mode: Mode?; var amount: Paise; var id: String { mode?.rawValue ?? "" } }
    /// Spending by payment mode. An empty mode stands for what friends paid.
    static func byMode(_ entries: [Entry]) -> [Way] {
        (Mode.allCases.map { Optional($0) } + [nil]).map { mode in Way(mode: mode, amount: entries.filter { ($0.paidBy != nil ? nil : $0.mode) == mode }.total) }.filter { $0.amount > 0 }.stableSorted { $0.amount > $1.amount }
    }
    struct Change: Equatable { var categoryId: String, now: Paise, before: Paise }
    /// How much more or less each category cost than in the month before, up to the same day when the month is still running.
    static func changes(_ entries: [Entry], _ month: MonthKey, today: ISODate) -> [Change] {
        guard Budget.compare(entries, month, today: today) != nil else { return [] }
        let previous = Dates.shift(month, -1), d = Dates.parts(today).d
        var earlier = entries.within(previous)
        if month == Dates.month(today) && d < Dates.length(month) { let until = Dates.dayIn(previous, d); earlier = earlier.filter { $0.date <= until } }
        let now = byCategory(entries.within(month)), before = byCategory(earlier)
        let ids = now.map(\.categoryId) + before.map(\.categoryId).filter { id in !now.contains { $0.categoryId == id } }
        return ids.map { id in Change(categoryId: id, now: now.first { $0.categoryId == id }?.amount ?? 0, before: before.first { $0.categoryId == id }?.amount ?? 0) }
            .filter { $0.now != $0.before }.stableSorted { abs($0.now - $0.before) > abs($1.now - $1.before) }
    }
    /// ₹950, ₹13.9K, ₹1.2L, ₹3Cr. For the tight spots on a graph.
    static func short(_ paise: Paise) -> String {
        let r = Double((Double(paise) / 100).rounded())
        func cut(_ n: Double) -> String { let x = n >= 100 ? n.rounded() : (n * 10).rounded() / 10; return x == x.rounded() ? String(Int(x)) : String(x) }
        if r >= 9_995_000 { return "₹\(cut(r / 10_000_000))Cr" }
        if r >= 99_950 { return "₹\(cut(r / 100_000))L" }
        return r >= 1000 ? "₹\(cut(r / 1000))K" : "₹\(Int(r))"
    }
}
