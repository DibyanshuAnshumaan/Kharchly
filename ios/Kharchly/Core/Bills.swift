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
    /// A due date not far before `after`, so a rule that began years ago doesn't have to be counted from its start.
    private static func close(_ rule: Recurring, _ after: ISODate?) -> Int {
        guard let after, after > rule.start else { return 0 }
        let every = max(1, rule.rhythm.every), days = Dates.gap(rule.start, after)
        let step = switch rule.rhythm.unit { case .days: every; case .week: every * 7; case .month: every * 31; case .year: every * 366 }
        return max(0, days / step - 1)
    }
    /// Due dates later than `after` (nil = from the very first) up to and including `through`.
    static func between(_ rule: Recurring, after: ISODate?, through: ISODate) -> [ISODate] {
        var out: [ISODate] = [], n = close(rule, after)
        while true {
            let d = date(rule, n); n += 1
            if d > through { return out }
            if after == nil || d > after! { out.append(d) }
        }
    }
    static func next(_ rule: Recurring, after: ISODate?) -> ISODate {
        var n = close(rule, after)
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
    /// A bill the person pays themselves starts with its latest due date open, not every one since the first.
    static func settleOld(_ rule: Recurring, today: ISODate) -> Recurring {
        let past = rule.auto ? [] : between(rule, after: rule.processedThrough, through: today)
        guard past.count > 1 else { return rule }
        var next = rule; next.processedThrough = past[past.count - 2]; return next
    }
    /// Leaves out the next due date once.
    static func skip(_ rule: Recurring) -> Recurring { var next = rule; next.processedThrough = nextOpen(rule); return next }
    /// Bills missed while paused are left out.
    static func resume(_ rule: Recurring, today: ISODate) -> Recurring { var next = rule; next.paused = false; next.processedThrough = later(rule.processedThrough, Dates.add(today, days: -1)); return next }

    // ----- which bill an expense pays -----
    private static func period(_ rule: Recurring) -> Int {
        let one = switch rule.rhythm.unit { case .days: 1; case .week: 7; case .month: 31; case .year: 366 }
        return one * rule.rhythm.every
    }
    /// How many days either side of its due date a payment can still be for that bill.
    private static func reach(_ rule: Recurring) -> Int { min(20, max(3, period(rule) / 2)) }
    struct Target: Equatable { var due: ISODate; var replaces: Entry? }
    /// The due date an expense was added for by itself. It is the end of its name, unless a made-up file says something else there.
    private static func day(of e: Entry) -> ISODate { if e.id.hasPrefix("bill:") { let end = String(e.id.suffix(10)); if Dates.isDate(end), end < "2200" { return end } }; return e.date }
    /// What a payment made on `day` is for: the next open due date, or, when the app has just added this bill
    /// by itself, that same bill. In that case the payment takes the automatic entry's place.
    static func target(_ rule: Recurring, on day: ISODate, _ entries: [Entry]) -> Target {
        let due = nextOpen(rule)
        guard rule.auto else { return Target(due: due) }
        let mine = "bill:\(rule.id):"
        guard let added = entries.filter({ $0.id.hasPrefix(mine) }).min(by: { abs(Dates.gap($0.date, day)) < abs(Dates.gap($1.date, day)) }) else { return Target(due: due) }
        let gap = abs(Dates.gap(added.date, day))
        return gap <= reach(rule) && gap <= abs(Dates.gap(day, due)) ? Target(due: Self.day(of: added), replaces: added) : Target(due: due)
    }
    struct Plan { var entry: Entry, rules: [Recurring], drop: [String] }
    /// Works out everything that changes when an expense is saved, with or without a bill linked to it.
    static func plan(_ draft: Entry, old: Entry?, ruleId: String?, entries: [Entry], rules: [Recurring]) -> Plan {
        var changed: [Recurring] = [], drop: [String] = []
        func get(_ id: String) -> Recurring? { changed.first { $0.id == id } ?? rules.first { $0.id == id } }
        func set(_ r: Recurring) { if let i = changed.firstIndex(where: { $0.id == r.id }) { changed[i] = r } else { changed.append(r) } }
        if let was = old?.link, let r = get(was.ruleId) { set(unpay(r, was)) }
        var next = draft
        next.link = nil; next.recurringId = old != nil && old?.link == nil ? old?.recurringId : nil
        if let ruleId, let rule = get(ruleId) {
            let kept = old?.link?.ruleId == rule.id ? old?.link : nil // still the payment for the same due date
            let t = kept.map { Target(due: $0.due) } ?? target(rule, on: draft.date, entries.filter { $0.id != old?.id })
            if let r = t.replaces { drop.append(r.id) }
            let after = t.replaces != nil && !countsFromPayment(rule) ? rule : pay(rule, on: draft.date, due: t.due)
            next.link = Link(ruleId: rule.id, due: t.due, before: Schedule(start: rule.start, processedThrough: rule.processedThrough), after: Schedule(start: after.start, processedThrough: after.processedThrough))
            next.recurringId = rule.id
            set(after)
        }
        return Plan(entry: next, rules: changed, drop: drop)
    }
    struct Match { var rule: Recurring, target: Target }
    /// The bill to ask about when an expense is saved. The bill's full name in the note always counts, whatever
    /// the amount. Part of the name needs a similar amount, and no name needs the same category and amount.
    static func suggest(amount: Paise, categoryId: String, note: String, date: ISODate, entries: [Entry], rules: [Recurring]) -> Match? {
        guard amount > 0 else { return nil }
        let note = Memory.words(note)
        var best: (match: Match, score: Double)?
        for rule in rules where !rule.paused {
            let name = Memory.words(rule.name)
            let named = !name.isEmpty && " \(note) ".contains(" \(name) ")
            // A bus ride isn't the bus pass, so a part of the name isn't enough by itself.
            let partly = note.utf16.count >= 3 && " \(name) ".contains(" \(note) ") && amount * 2 >= rule.amount && amount <= rule.amount * 2
            let alike = rule.categoryId == categoryId && rule.amount == amount
            guard named || partly || alike else { continue }
            let t = target(rule, on: date, entries), early = Dates.gap(date, t.due)
            // By name: up to one whole period ahead, or late by any number of days.
            let far = named ? early > max(31, period(rule)) + 7 : (early > reach(rule) || (rule.auto && early < -reach(rule)))
            if far { continue }
            let score = Double((named ? 8 : partly ? 4 : 0) + (alike ? 3 : 0) + (rule.categoryId == categoryId ? 1 : 0)) - Double(min(20, abs(early))) / 100
            if best == nil || score > best!.score { best = (Match(rule: rule, target: t), score) }
        }
        return best?.match
    }

    // ----- what to show -----
    enum State: String { case paused, overdue, today, paid, due }
    /// `due` is the next date to pay.
    struct Status: Equatable { var state: State, due: ISODate, paidOn: ISODate? }
    /// Paid, until the next date arrives. Overdue once that date has passed without a payment.
    static func status(_ rule: Recurring, _ entries: [Entry], today: ISODate) -> Status {
        let due = nextOpen(rule)
        var settled: ISODate?, paidOn: ISODate?
        for e in entries where e.recurringId == rule.id {
            let at = e.link.map { countsFromPayment(rule) ? $0.after.start : $0.due } ?? day(of: e)
            if settled == nil || at > settled! { settled = at; paidOn = e.date }
        }
        let paid = settled.map { next(rule, after: $0) == due } ?? false
        return Status(state: rule.paused ? .paused : due < today ? .overdue : due == today ? .today : paid ? .paid : .due, due: due, paidOn: paid ? paidOn : nil)
    }
    /// One bill on one date, paid or still to pay. `rule` is empty when the recurring expense has been deleted since.
    struct Item: Identifiable { var id: String, rule: Recurring?, entry: Entry?, name: String, categoryId: String, date: ISODate, amount: Paise, state: State }
    /// Every bill of a month in date order. The current month also carries the ones still open from before it.
    static func inMonth(_ month: MonthKey, entries: [Entry], rules: [Recurring], today: ISODate) -> [Item] {
        var out: [Item] = []
        for e in entries {
            guard let id = e.recurringId else { continue }
            let rule = rules.first { $0.id == id }
            let date = e.link.flatMap { rule.map(countsFromPayment) == true ? nil : $0.due } ?? day(of: e)
            if Dates.month(date) == month { out.append(Item(id: e.id, rule: rule, entry: e, name: rule?.name ?? (e.note.isEmpty ? "Bill" : e.note), categoryId: e.categoryId, date: date, amount: e.amount, state: .paid)) }
        }
        let now = Dates.month(today)
        for d in upcoming(rules, today: today, through: Dates.endOfMonth("\(month)-01")) where Dates.month(d.date) == month || (month == now && d.date < today) {
            out.append(Item(id: "\(d.rule.id):\(d.date)", rule: d.rule, entry: nil, name: d.rule.name, categoryId: d.rule.categoryId, date: d.date, amount: d.rule.amount, state: d.date < today ? .overdue : d.date == today ? .today : .due))
        }
        return out.stableSorted { a, b in a.date != b.date ? a.date < b.date : a.name < b.name }
    }
    static func label(_ r: Repeat) -> String {
        if r.unit == .days { return r.every == 1 ? "Every day" : "Every \(r.every) days" }
        if r.every == 1 { return switch r.unit { case .week: "Weekly"; case .month: "Monthly"; default: "Yearly" } }
        return "Every \(r.every) \(r.unit.rawValue)s"
    }
}
