import Foundation

/// What each account, card and the wallet holds. A place is an account's id, or "cash".
enum Balance {
    static let cash = "cash"

    /// Where an expense was paid from. Empty when no account was chosen, or a friend paid.
    static func paidFrom(_ e: Entry) -> String? { e.paidBy != nil ? nil : e.mode == .cash ? cash : e.accountId }
    static func opening(_ place: String, _ d: AppData) -> Opening? { place == cash ? d.settings.cashOpening : d.accounts.first { $0.id == place }?.opening }

    fileprivate struct Moment {
        var date: ISODate, time: String?, createdAt: Int
        init(_ e: Entry) { date = e.date; time = e.time; createdAt = e.createdAt }
        init(_ f: Flow) { date = f.date; time = f.time; createdAt = f.createdAt }
        func before(_ o: Moment) -> Bool {
            if date != o.date { return date < o.date }
            let a = time ?? "", b = o.time ?? ""
            return a != b ? a < b : createdAt < o.createdAt
        }
        /// An expense from last week that is only logged today was already part of the amount the person typed,
        /// so it must not be taken off again.
        func after(_ o: Opening) -> Bool {
            if date != o.date { return date > o.date }
            if let time, time != o.time { return time > o.time }
            return createdAt > o.setAt
        }
    }
    static func happenedAfter(_ e: Entry, _ o: Opening) -> Bool { Moment(e).after(o) }

    /// What a card owes going only by what was logged on it, for a card whose amount was never entered. A payment
    /// can't take it past zero, because the part that isn't logged is what the rest of the payment was for.
    private static func logged(_ card: String, _ d: AppData, through: ISODate?) -> Paise {
        var list: [(at: Moment, change: Paise)] = []
        for e in d.entries where paidFrom(e) == card { list.append((Moment(e), -e.amount)) }
        for f in d.flows { if f.to == card { list.append((Moment(f), f.amount)) }; if f.from == card { list.append((Moment(f), -f.amount)) } }
        return list.filter { through == nil || $0.at.date <= through! }.stableSorted { $0.at.before($1.at) }
            .reduce(0) { sum, x in x.change > 0 ? min(0, sum + x.change) : sum + x.change }
    }

    /// What the place holds now, or held at the end of `through`. Nothing when no balance had been entered for it by then. A credit card always has one.
    static func of(_ place: String, _ d: AppData, through: ISODate? = nil) -> Paise? {
        let start = opening(place, d)
        if start == nil, d.accounts.first(where: { $0.id == place })?.isCard == true { return logged(place, d, through: through) }
        guard let start, through == nil || start.date <= through! else { return nil }
        func counts(_ m: Moment) -> Bool { m.after(start) && (through == nil || m.date <= through!) }
        var sum = start.amount
        for e in d.entries where paidFrom(e) == place && counts(Moment(e)) { sum -= e.amount }
        for f in d.flows where (f.to == place || f.from == place) && counts(Moment(f)) {
            if f.to == place { sum += f.amount }
            if f.from == place { sum -= f.amount }
        }
        return sum
    }

    struct Activity: Identifiable {
        enum What { case expense(Entry), flow(Flow, change: Paise), set(Opening) }
        var date: ISODate, what: What
        var id: String { switch what { case .expense(let e): e.id; case .flow(let f, _): "flow:\(f.id)"; case .set: "set" } }
    }
    /// Everything that touched a place, latest first, with the moment its balance was entered.
    static func activity(_ place: String, _ d: AppData) -> [Activity] {
        var list: [(at: Moment, item: Activity)] = []
        for e in d.entries where paidFrom(e) == place { list.append((Moment(e), Activity(date: e.date, what: .expense(e)))) }
        for f in d.flows where f.to == place || f.from == place { list.append((Moment(f), Activity(date: f.date, what: .flow(f, change: f.to == place ? f.amount : -f.amount)))) }
        let sorted = list.stableSorted { a, b in b.at.before(a.at) }
        guard let start = opening(place, d) else { return sorted.map(\.item) }
        return sorted.filter { $0.at.after(start) }.map(\.item) + [Activity(date: start.date, what: .set(start))] + sorted.filter { !$0.at.after(start) }.map(\.item)
    }
}

/// A credit card's limit, statement and bill, worked out from its expenses and payments.
enum Cards {
    struct Bill: Equatable {
        enum State: String { case paid, due, today, overdue }
        var due: ISODate, state: State
        /// What the statement came to and what is left of it. Empty when the app wasn't keeping count by then.
        var billed: Paise?, left: Paise?
    }
    struct Status: Equatable {
        /// What is owed now, below zero when too much was paid.
        var owed: Paise, limit: Paise?, free: Paise?
        /// A part of one, never rounded, so a small purchase still shows.
        var used: Double?
        /// The next statement, and the bill from the one before it.
        var statement: ISODate?, bill: Bill?
    }
    /// The latest such day up to `date`, and the first one after it.
    private static func last(_ day: Int, _ date: ISODate) -> ISODate { let here = Dates.dayIn(Dates.month(date), day); return here <= date ? here : Dates.dayIn(Dates.shift(Dates.month(date), -1), day) }
    private static func next(_ day: Int, _ date: ISODate) -> ISODate { let here = Dates.dayIn(Dates.month(date), day); return here > date ? here : Dates.dayIn(Dates.shift(Dates.month(date), 1), day) }

    /// "9%", or "Under 1%" instead of a nought that looks like nothing happened.
    static func usedText(_ used: Double) -> String { used > 0 && used < 0.01 ? "Under 1%" : "\(Int((used * 100).rounded()))%" }

    static func status(_ a: Account, _ d: AppData, today: ISODate) -> Status {
        let owed = -(Balance.of(a.id, d) ?? 0), limit = a.card?.limit
        return Status(owed: owed, limit: limit, free: limit.map { $0 - max(0, owed) }, used: limit.map { max(0, Double(owed) / Double($0)) }, statement: a.card?.statementDay.map { next($0, today) },
                      bill: a.card?.dueDay.map { bill(a, d, today: today, statementDay: a.card?.statementDay, dueDay: $0, owed: owed) })
    }
    private static func bill(_ a: Account, _ d: AppData, today: ISODate, statementDay: Int?, dueDay: Int, owed: Paise) -> Bill {
        guard let statementDay else {
            let now = last(dueDay, today) == today
            return Bill(due: now ? today : next(dueDay, today), state: owed <= 0 ? .paid : now ? .today : .due)
        }
        let closed = last(statementDay, today), due = next(dueDay, closed)
        // With no amount ever entered, only a card already in use by then can say what its bill was.
        let known = a.opening != nil || d.entries.contains { Balance.paidFrom($0) == a.id && $0.date <= closed }
        let billed = known ? Balance.of(a.id, d, through: closed).map { max(0, -$0) } : nil
        let paid = d.flows.reduce(0) { $1.to == a.id && $1.date > closed ? $0 + $1.amount : $0 }
        let left = owed <= 0 ? 0 : billed.map { max(0, $0 - paid) }
        // Past its date with no amount known, there is nothing to chase: the next bill is the one that matters.
        if due < today && left == nil { return Bill(due: next(dueDay, next(statementDay, today)), state: .due) }
        return Bill(due: due, state: left == 0 ? .paid : due < today ? .overdue : due == today ? .today : .due, billed: billed, left: left)
    }

    struct Due: Identifiable { var account: Account, date: ISODate, state: Bill.State, billed: Paise?, left: Paise?; var id: String { "\(account.id):\(date)" } }
    /// `known` gives a status that was worked out before. Card bills that fall in a month: the current one, and the dates of the ones after it.
    static func inMonth(_ month: MonthKey, _ d: AppData, today: ISODate, known: ((Account) -> Status)? = nil) -> [Due] {
        d.accounts.compactMap { a -> Due? in
            guard !a.archived, a.isCard, let day = a.card?.dueDay, let b = (known?(a) ?? status(a, d, today: today)).bill else { return nil }
            // An overdue one stays in sight until it's paid.
            if Dates.month(b.due) == month || (b.state == .overdue && month == Dates.month(today)) { return Due(account: a, date: b.due, state: b.state, billed: b.billed, left: b.left) }
            let date = Dates.dayIn(month, day)
            return date > b.due && date > today ? Due(account: a, date: date, state: .due, billed: nil, left: nil) : nil
        }.stableSorted { $0.date < $1.date }
    }
}
