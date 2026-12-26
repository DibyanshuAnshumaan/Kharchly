import Foundation

enum Budget {
    static func amount(_ list: [FromMonth], in month: MonthKey) -> Paise? {
        let best = list.filter { $0.from <= month }.reduce(nil as FromMonth?) { $0 == nil || $1.from > $0!.from ? $1 : $0 }
        return best.flatMap { $0.amount > 0 ? $0.amount : nil }
    }
    /// Changes the budget from `month` onwards and leaves earlier months as they were.
    static func setting(_ list: [FromMonth], from month: MonthKey, to amount: Paise) -> [FromMonth] { list.filter { $0.from < month } + [FromMonth(from: month, amount: amount)] }

    struct Safe: Equatable {
        var budget: Paise, spent: Paise, budgetLeft: Paise, bills: [Bills.Due], held: Paise, available: Paise, daysLeft: Int, perDay: Paise
    }
    /// (budget left - bills still due this month) / days left, counting today. Rounded down to a whole rupee.
    static func safe(budget: Paise, entries: [Entry], rules: [Recurring], today: ISODate, holdBills: Bool) -> Safe {
        let spent = entries.within(Dates.month(today)).total
        let bills = Bills.upcoming(rules, today: today, through: Dates.endOfMonth(today))
        let held = holdBills ? bills.reduce(0) { $0 + $1.rule.amount } : 0
        let left = budget - spent, available = left - held, days = Dates.daysLeft(today)
        return Safe(budget: budget, spent: spent, budgetLeft: left, bills: bills, held: held, available: available, daysLeft: days, perDay: available > 0 ? available / days / 100 * 100 : 0)
    }

    enum State: String { case fine, near, over }
    struct Limit: Identifiable { var category: Category, limit: Paise, spent: Paise, left: Paise, percent: Int, state: State; var id: String { category.id } }
    /// Categories with a limit in `month`, the most used up first. 80% counts as near.
    static func limits(_ categories: [Category], _ entries: [Entry], in month: MonthKey) -> [Limit] {
        var spentBy: [String: Paise] = [:]
        for e in entries.within(month) { spentBy[e.categoryId, default: 0] += e.amount }
        return categories.compactMap { c -> Limit? in
            guard !c.archived, let limit = amount(c.limits, in: month) else { return nil }
            let spent = max(0, spentBy[c.id] ?? 0)
            return Limit(category: c, limit: limit, spent: spent, left: limit - spent, percent: spent * 100 / limit, state: spent > limit ? .over : spent * 100 >= limit * 80 ? .near : .fine)
        }.stableSorted { a, b in
            let x = Double(a.spent) / Double(a.limit), y = Double(b.spent) / Double(b.limit)
            return x != y ? x > y : a.category.order < b.category.order
        }
    }
    /// The limit to mention after an expense was saved: when it passes 80%, and every time while it is over.
    static func mention(_ categories: [Category], _ id: String, before: [Entry], after: [Entry], in month: MonthKey) -> Limit? {
        guard let now = limits(categories, after, in: month).first(where: { $0.id == id }), let was = limits(categories, before, in: month).first(where: { $0.id == id }), now.spent > was.spent else { return nil }
        return now.state == .over || (now.state == .near && was.state == .fine) ? now : nil
    }

    // ----- the graph -----
    /// What had been spent by the end of each day of the month.
    static func running(_ entries: [Entry], _ month: MonthKey) -> [Paise] {
        var sum = 0
        return daily(entries, month).map { sum += $0; return sum }
    }
    static func daily(_ entries: [Entry], _ month: MonthKey) -> [Paise] {
        var days = [Paise](repeating: 0, count: Dates.length(month))
        for e in entries.within(month) { days[Dates.parts(e.date).d - 1] += e.amount }
        return days
    }
    struct Comparison: Equatable { var now: Paise, before: Paise }
    /// Against the month before. A month still running is held against the same number of days, so the two are fair.
    static func compare(_ entries: [Entry], _ month: MonthKey, today: ISODate) -> Comparison? {
        let previous = Dates.shift(month, -1), earlier = entries.within(previous)
        guard !earlier.isEmpty else { return nil }
        let now = entries.within(month).total, d = Dates.parts(today).d
        if month != Dates.month(today) || d >= Dates.length(month) { return Comparison(now: now, before: earlier.total) }
        let p = Dates.parts(previous), until = Dates.make(p.y, p.m, min(d, Dates.length(previous)))
        return Comparison(now: now, before: earlier.filter { $0.date <= until }.total)
    }
}

extension Array where Element == Entry {
    func within(_ month: MonthKey) -> [Entry] { filter { $0.date.hasPrefix(month) } }
    var total: Paise { reduce(0) { $0 + $1.amount } }
    /// Latest day first, then latest time. Expenses with no time go last within their day.
    var newestFirst: [Entry] {
        stableSorted { a, b in
            if a.date != b.date { return a.date > b.date }
            let x = a.time ?? "", y = b.time ?? ""
            return x != y ? x > y : a.createdAt > b.createdAt
        }
    }
}
extension Array {
    /// Keeps equal items in the order they were in.
    func stableSorted(_ before: (Element, Element) -> Bool) -> [Element] {
        enumerated().sorted { a, b in before(a.element, b.element) || (!before(b.element, a.element) && a.offset < b.offset) }.map(\.element)
    }
}
