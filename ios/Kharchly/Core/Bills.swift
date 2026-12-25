import Foundation

/// Recurring expenses: when they are due, adding the ones that have arrived, and paying them.
enum Bills {
    struct Due: Hashable { var rule: Recurring, date: ISODate }

    /// The nth due date (0 = first), always counted from the first one.
    static func date(_ rule: Recurring, _ n: Int) -> ISODate {
        let every = max(1, rule.rhythm.every) * n
        switch rule.rhythm.unit {
        case .days: return Dates.add(rule.start, days: every)
        case .week: return Dates.add(rule.start, days: every * 7)
        case .month: return Dates.add(rule.start, months: every)
        case .year: return Dates.add(rule.start, months: every * 12)
        }
    }
    /// Due dates later than `after` (nil = from the very first) up to and including `through`.
    static func between(_ rule: Recurring, after: ISODate?, through: ISODate) -> [ISODate] {
        var out: [ISODate] = [], n = 0
        while true {
            let d = date(rule, n); n += 1
            if d > through { return out }
            if after == nil || d > after! { out.append(d) }
        }
    }
    static func next(_ rule: Recurring, after: ISODate?) -> ISODate {
        var n = 0
        while true { let d = date(rule, n); n += 1; if after == nil || d > after! { return d } }
    }
    static func later(_ a: ISODate?, _ b: ISODate) -> ISODate { a.map { $0 > b ? $0 : b } ?? b }
    /// The first due date nobody has dealt with yet.
    static func nextOpen(_ rule: Recurring) -> ISODate { next(rule, after: rule.processedThrough) }

    /// Adds every due date that has arrived since the app last looked, each on its own date. `processedThrough` moves
    /// forward with it, so running this again adds nothing, and an automatic entry that was deleted stays deleted.
    static func catchUp(_ rules: [Recurring], today: ISODate, now: Int) -> (entries: [Entry], rules: [Recurring]) {
        var entries: [Entry] = [], changed: [Recurring] = []
        for rule in rules {
            if rule.paused || !rule.auto || (rule.processedThrough ?? "") >= today { continue }
            for d in between(rule, after: rule.processedThrough, through: today) {
                entries.append(Entry(id: "bill:\(rule.id):\(d)", amount: rule.amount, categoryId: rule.categoryId, note: rule.name, mode: rule.mode, accountId: rule.accountId, date: d, createdAt: now + entries.count, time: nil, recurringId: rule.id, link: nil))
            }
            var next = rule; next.processedThrough = today; changed.append(next)
        }
        return (entries, changed)
    }

    /// What is still to be paid up to `through`. Bills that wait for the person stay in the list after their date.
    static func upcoming(_ rules: [Recurring], today: ISODate, through: ISODate) -> [Due] {
        rules.filter { !$0.paused }
            .flatMap { r in between(r, after: r.auto ? later(r.processedThrough, today) : r.processedThrough, through: through).map { Due(rule: r, date: $0) } }
            .stableSorted { a, b in a.date != b.date ? a.date < b.date : a.rule.createdAt < b.rule.createdAt }
    }
    /// One line per bill: its next open date.
    static func soonest(_ rules: [Recurring], today: ISODate, through: ISODate) -> [Due] {
        var seen = Set<String>()
        return upcoming(rules, today: today, through: through).filter { seen.insert($0.rule.id).inserted }
    }

    // ----- payments -----
    /// Recharges and the like run for N days from the day they were paid. Rent keeps its date.
    static func countsFromPayment(_ rule: Recurring) -> Bool { rule.rhythm.unit == .days }
    static func pay(_ rule: Recurring, on day: ISODate, due: ISODate) -> Recurring {
        var next = rule
        if countsFromPayment(rule) { next.start = day; next.processedThrough = day } else { next.processedThrough = later(rule.processedThrough, due) }
        return next
    }
    /// Takes a payment back, unless the bill has moved on or been changed since.
    static func unpay(_ rule: Recurring, _ link: Link) -> Recurring {
        guard rule.start == link.after.start else { return rule }
        var passed = false
        if rule.auto, let paid = link.after.processedThrough, let now = rule.processedThrough, now > paid { passed = between(rule, after: paid, through: now).isEmpty }
        guard rule.processedThrough == link.after.processedThrough || passed else { return rule }
        var back = rule
        back.start = link.before.start; back.processedThrough = link.before.processedThrough
        return back
    }
    /// An expense that pays a bill keeps doing so when it's edited, for the same due date.
    static func edited(_ entry: Entry, rules: [Recurring]) -> (entry: Entry, rule: Recurring?) {
        guard let link = entry.link, let rule = rules.first(where: { $0.id == link.ruleId }) else { return (entry, nil) }
        let open = unpay(rule, link), after = pay(open, on: entry.date, due: link.due)
        var next = entry
        next.link = Link(ruleId: rule.id, due: link.due, before: Schedule(start: open.start, processedThrough: open.processedThrough), after: Schedule(start: after.start, processedThrough: after.processedThrough))
        return (next, after)
    }
}
