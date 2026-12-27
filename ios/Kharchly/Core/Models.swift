import Foundation

// The same records as the web app, so a backup moves between the two unchanged.

enum Mode: String, Codable, CaseIterable, Identifiable {
    case upi, cash, card, credit, net
    var id: String { rawValue }
    var label: String { switch self { case .upi: "UPI"; case .cash: "Cash"; case .card: "Debit Card"; case .credit: "Credit Card"; case .net: "Net Banking" } }
    var short: String { switch self { case .upi: "UPI"; case .cash: "Cash"; case .card: "Debit"; case .credit: "Credit"; case .net: "Net Bank" } }
    /// UPI works with bank accounts and with some credit cards.
    func works(with account: Account) -> Bool {
        switch self { case .cash: false; case .credit: account.isCard; case .upi: true; case .card, .net: !account.isCard }
    }
}

/// An amount that applies from a month until the next one in the list. 0 means none.
struct FromMonth: Codable, Equatable { var from: MonthKey; var amount: Paise }

struct Category: Codable, Equatable, Identifiable {
    var id: String, name: String, icon: String, color: String, order: Int, archived: Bool, limits: [FromMonth]
}
extension Category {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id); name = try c.decode(String.self, forKey: .name); icon = try c.decode(String.self, forKey: .icon)
        color = try c.decodeIfPresent(String.self, forKey: .color) ?? "blue"; order = try c.decode(Int.self, forKey: .order)
        archived = try c.decodeIfPresent(Bool.self, forKey: .archived) ?? false; limits = try c.decodeIfPresent([FromMonth].self, forKey: .limits) ?? []
    }
    static let unknown = Category(id: "", name: "Uncategorised", icon: "pricetag", color: "blue", order: 999, archived: true, limits: [])
}

/// What an account held at the moment the person entered it. Only what happened after that changes the balance.
struct Opening: Codable, Equatable { var amount: Paise, date: ISODate, time: String, setAt: Int }
extension Opening {
    init?(_ value: JSONValue?) {
        guard let o = value?.object, let amount = o["amount"]?.int, let date = o["date"]?.string, let time = o["time"]?.string, let setAt = o["setAt"]?.int else { return nil }
        self.init(amount: amount, date: date, time: time, setAt: setAt)
    }
    var json: JSONValue { .object(["amount": .int(amount), "date": .string(date), "time": .string(time), "setAt": .int(setAt)]) }
}
/// A credit card's limit, and the days of the month its statement comes and its bill is due.
struct CardInfo: Codable, Equatable {
    var limit: Paise?, statementDay: Int?, dueDay: Int?
    /// The theme picked for the card. Only this app has them, and the web app leaves it out.
    var look: String? = nil
}

enum AccountKind: String, Codable, CaseIterable, Identifiable {
    case savings, salary, current, minor, credit
    var id: String { rawValue }
    var label: String { switch self { case .savings: "Savings Account"; case .salary: "Salary Account"; case .current: "Current Account"; case .minor: "Minor Account"; case .credit: "Credit Card" } }
}
struct Account: Codable, Equatable, Identifiable {
    var id: String, name: String, kind: AccountKind?, order: Int, archived: Bool
    /// A credit card's balance is below zero while money is owed on it.
    var opening: Opening?, card: CardInfo?
    var isCard: Bool { kind == .credit }
}
extension Account {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id); name = try c.decode(String.self, forKey: .name); kind = try c.decodeIfPresent(String.self, forKey: .kind).flatMap(AccountKind.init)
        order = try c.decode(Int.self, forKey: .order); archived = try c.decodeIfPresent(Bool.self, forKey: .archived) ?? false
        opening = try c.decodeIfPresent(Opening.self, forKey: .opening); card = try c.decodeIfPresent(CardInfo.self, forKey: .card)
        func day(_ n: Int?) -> Int? { n.flatMap { (1...31).contains($0) ? $0 : nil } }
        if var given = card { given.statementDay = day(given.statementDay); given.dueDay = day(given.dueDay); card = given }
    }
}

struct Schedule: Codable, Equatable { var start: ISODate; var processedThrough: ISODate? }
extension Schedule {
    func encode(to encoder: Encoder) throws { var c = encoder.container(keyedBy: CodingKeys.self); try c.encode(start, forKey: .start); try c.encode(processedThrough, forKey: .processedThrough) }
}
/// Which due date a payment settled, and the bill's schedule either side of it, so it can be undone.
struct Link: Codable, Equatable { var ruleId: String, due: ISODate, before: Schedule, after: Schedule }
/// What one friend owes for one expense.
struct Share: Codable, Equatable { var personId: String; var amount: Paise }

struct Entry: Equatable, Identifiable {
    var id: String, amount: Paise, categoryId: String, note: String, mode: Mode, accountId: String? = nil, date: ISODate, createdAt: Int
    /// "HH:MM". Empty for recurring expenses, which are added for a day and not a moment.
    var time: String?
    var recurringId: String? = nil, link: Link? = nil, shares: [Share] = []
    /// The friend who paid. The amount is then only this person's own share.
    var paidBy: String?
}
extension Entry: Codable {
    enum CodingKeys: String, CodingKey { case id, amount, categoryId, note, mode, accountId, date, createdAt, time, recurringId, link, shares, paidBy }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id); amount = try c.decode(Int.self, forKey: .amount); categoryId = try c.decode(String.self, forKey: .categoryId)
        note = try c.decode(String.self, forKey: .note); mode = try c.decode(Mode.self, forKey: .mode); accountId = try c.decodeIfPresent(String.self, forKey: .accountId)
        date = try c.decode(String.self, forKey: .date); createdAt = try c.decode(Int.self, forKey: .createdAt)
        recurringId = try c.decodeIfPresent(String.self, forKey: .recurringId); link = try c.decodeIfPresent(Link.self, forKey: .link)
        shares = try c.decodeIfPresent([Share].self, forKey: .shares) ?? []; paidBy = try c.decodeIfPresent(String.self, forKey: .paidBy)
        let given = try c.decodeIfPresent(String.self, forKey: .time)
        if c.contains(.time), given.map(Dates.isTime) ?? true { time = given } else {
            // Expenses from before version 1.2.0 have no time. If one was logged on its own day, use that moment.
            let logged = Date(timeIntervalSince1970: Double(createdAt) / 1000)
            time = recurringId == nil && Dates.today(logged) == date ? Dates.clock(logged) : nil
        }
    }
    /// Writes empty fields as null, the way the web app does. A missing time would be read as "from an old version".
    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(id, forKey: .id); try c.encode(amount, forKey: .amount); try c.encode(categoryId, forKey: .categoryId); try c.encode(note, forKey: .note)
        try c.encode(mode, forKey: .mode); try c.encode(accountId, forKey: .accountId); try c.encode(date, forKey: .date); try c.encode(createdAt, forKey: .createdAt)
        try c.encode(time, forKey: .time); try c.encode(recurringId, forKey: .recurringId); try c.encode(link, forKey: .link); try c.encode(shares, forKey: .shares); try c.encode(paidBy, forKey: .paidBy)
    }
}

struct Repeat: Codable, Hashable {
    enum Unit: String, Codable { case week, month, year, days }
    var unit: Unit; var every: Int
}
struct Recurring: Codable, Hashable, Identifiable {
    var id: String, name: String, amount: Paise, categoryId: String, mode: Mode, accountId: String? = nil
    /// First due date. Every later date is counted from this one.
    var start: ISODate, rhythm: Repeat, paused: Bool, createdAt: Int
    /// true: added on the due date. false: stays due until the person logs the payment.
    var auto: Bool
    /// Every due date up to and including this one has been dealt with.
    var processedThrough: ISODate?
    enum CodingKeys: String, CodingKey { case id, name, amount, categoryId, mode, accountId, start, rhythm = "repeat", paused, createdAt, auto, processedThrough }
}
extension Recurring {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id); name = try c.decode(String.self, forKey: .name); amount = try c.decode(Int.self, forKey: .amount)
        categoryId = try c.decode(String.self, forKey: .categoryId); mode = try c.decode(Mode.self, forKey: .mode); accountId = try c.decodeIfPresent(String.self, forKey: .accountId)
        start = try c.decode(String.self, forKey: .start); rhythm = try c.decode(Repeat.self, forKey: .rhythm); paused = try c.decodeIfPresent(Bool.self, forKey: .paused) ?? false
        createdAt = try c.decode(Int.self, forKey: .createdAt); auto = try c.decodeIfPresent(Bool.self, forKey: .auto) ?? true; processedThrough = try c.decodeIfPresent(String.self, forKey: .processedThrough)
    }
}

/// Money received, moved between two places, or paid to a friend. None of it is spending.
struct Flow: Codable, Equatable, Identifiable {
    var id: String, amount: Paise, from: String?, to: String?, note: String, date: ISODate, time: String?, createdAt: Int, personId: String?
}
struct Person: Codable, Equatable, Identifiable { var id: String, name: String, createdAt: Int, archived: Bool }

/// Something to save for. A move below zero took money out again.
struct GoalMove: Codable, Equatable, Identifiable { var id: String, amount: Paise, date: ISODate, createdAt: Int }
struct Goal: Codable, Equatable, Identifiable {
    var id: String, name: String, target: Paise, icon: String, color: String, createdAt: Int, moves: [GoalMove]
    var saved: Paise { moves.reduce(0) { $0 + $1.amount } }
    var reached: Bool { saved >= target }
    /// Never 100 before it is reached.
    var percent: Int { reached ? 100 : max(0, min(99, saved * 100 / max(1, target))) }
}

/// The settings exactly as they came, with names for the ones this version uses.
struct Settings: Codable, Equatable {
    private(set) var raw: [String: JSONValue]
    init(raw: [String: JSONValue] = Settings.standard) { self.raw = raw }
    init(from decoder: Decoder) throws { raw = try decoder.singleValueContainer().decode([String: JSONValue].self) }
    func encode(to encoder: Encoder) throws { var c = encoder.singleValueContainer(); try c.encode(raw) }
    subscript(key: String) -> JSONValue? { get { raw[key] } set { raw[key] = newValue } }

    static let standard: [String: JSONValue] = [
        "key": .string("settings"), "budgets": .array([]), "cashOpening": .null, "holdBills": .bool(true), "openToAdd": .bool(false), "remember": .bool(true),
        "lastMode": .string("upi"), "lastAccount": .object([:]), "theme": .string("system"), "onboarded": .bool(false), "lastBackupAt": .null, "lock": .null, "cloud": .null,
    ]
    var budgets: [FromMonth] {
        get { (raw["budgets"]?.array ?? []).compactMap { b in guard let o = b.object, let from = o["from"]?.string, let amount = o["amount"]?.int else { return nil }; return FromMonth(from: from, amount: amount) } }
        set { raw["budgets"] = .array(newValue.map { .object(["from": .string($0.from), "amount": .int($0.amount)]) }) }
    }
    var cashOpening: Opening? { get { Opening(raw["cashOpening"]) } set { raw["cashOpening"] = newValue?.json ?? .null } }
    /// What suits this phone and nobody's next one, so it stays out of backups.
    var reminders: ReminderChoice {
        get {
            let o = raw["phone"]?.object?["reminders"]?.object ?? [:], plain = ReminderChoice()
            return ReminderChoice(on: o["on"]?.bool ?? plain.on, before: o["before"]?.int ?? plain.before, time: o["time"]?.string.flatMap { Dates.isTime($0) ? $0 : nil } ?? plain.time, asked: o["asked"]?.bool ?? plain.asked)
        }
        set {
            var phone = raw["phone"]?.object ?? [:]
            phone["reminders"] = .object(["on": .bool(newValue.on), "before": .int(newValue.before), "time": .string(newValue.time), "asked": .bool(newValue.asked)])
            raw["phone"] = .object(phone)
        }
    }
    var lock: LockChoice? {
        get {
            guard let o = raw["lock"]?.object else { return nil }
            let pin = o["pin"]?.object.flatMap { p in p["salt"]?.string.flatMap { s in p["hash"]?.string.flatMap { h in p["rounds"]?.int.map { PinHash(salt: s, hash: h, rounds: $0) } } } }
            let choice = LockChoice(face: o["face"]?.bool ?? false, pin: pin, after: o["after"]?.int ?? 0)
            return choice.face || choice.pin != nil ? choice : nil
        }
        set {
            guard let l = newValue, l.face || l.pin != nil else { raw["lock"] = .null; return }
            raw["lock"] = .object(["face": .bool(l.face), "after": .int(l.after), "pin": l.pin.map { .object(["salt": .string($0.salt), "hash": .string($0.hash), "rounds": .int($0.rounds)]) } ?? .null])
        }
    }
    var cloud: CloudPlan? {
        get {
            guard let o = raw["cloud"]?.object, let code = o["code"]?.string, let since = o["since"]?.int else { return nil }
            return CloudPlan(code: code, every: o["every"]?.int ?? 7, since: since, last: o["last"]?.int, print: o["print"]?.string)
        }
        set { raw["cloud"] = newValue.map { .object(["code": .string($0.code), "every": .int($0.every), "since": .int($0.since), "last": $0.last.map(JSONValue.int) ?? .null, "print": $0.print.map(JSONValue.string) ?? .null]) } ?? .null }
    }
    /// One thing under "phone", which holds what suits only this iPhone.
    private func phone(_ key: String) -> JSONValue? { raw["phone"]?.object?[key] }
    private mutating func setPhone(_ key: String, _ value: JSONValue) { var o = raw["phone"]?.object ?? [:]; o[key] = value; raw["phone"] = .object(o) }
    var text: TextSize { get { phone("text")?.string.flatMap(TextSize.init) ?? .auto } set { setPhone("text", .string(newValue.rawValue)) } }
    var hours: Tone.Hours { get { phone("hours")?.string.flatMap(Tone.Hours.init) ?? .auto } set { setPhone("hours", .string(newValue.rawValue)) } }
    var effects: Effects { get { phone("effects")?.string.flatMap(Effects.init) ?? .auto } set { setPhone("effects", .string(newValue.rawValue)) } }
    /// A light tap on number keys.
    var buzz: Bool { get { phone("buzz")?.bool ?? true } set { setPhone("buzz", .bool(newValue)) } }
    /// Whether widgets and reminders may show amounts while App Lock is on.
    var openWidgets: Bool { get { phone("openWidgets")?.bool ?? false } set { setPhone("openWidgets", .bool(newValue)) } }
    /// Cloud Backup was on, but its recovery code didn't come along to this iPhone.
    var needsCode: Bool { get { phone("needsCode")?.bool ?? false } set { if newValue || needsCode { setPhone("needsCode", .bool(newValue)) } } }
    /// Whether an expense is filled in from its picture.
    var readPictures: Bool { get { phone("readPictures")?.bool ?? true } set { setPhone("readPictures", .bool(newValue)) } }
    var accent: Accent { get { raw["accent"]?.string.flatMap(Accent.init) ?? .indigo } set { raw["accent"] = .string(newValue.rawValue) } }
    var hero: Hero { get { raw["hero"]?.string.flatMap(Hero.init) ?? .safe } set { raw["hero"] = .string(newValue.rawValue) } }
    /// Keeps the person's order and choices. Drops what this version doesn't know, and adds what a later version brought.
    var home: [HomeRow] {
        get {
            var rows: [HomeRow] = []
            for x in raw["home"]?.array ?? [] { if let part = x.object?["id"]?.string.flatMap(HomePart.init), !rows.contains(where: { $0.id == part }) { rows.append(HomeRow(id: part, on: x.object?["on"]?.bool == true)) } }
            return rows + HomeRow.standard.filter { s in !rows.contains { $0.id == s.id } }
        }
        set { raw["home"] = .array(newValue.map { .object(["id": .string($0.id.rawValue), "on": .bool($0.on)]) }) }
    }
    var lastBackup: Int? { get { raw["lastBackupAt"]?.int } set { raw["lastBackupAt"] = newValue.map(JSONValue.int) ?? .null } }
    var holdBills: Bool { get { raw["holdBills"]?.bool ?? true } set { raw["holdBills"] = .bool(newValue) } }
    var openToAdd: Bool { get { raw["openToAdd"]?.bool ?? false } set { raw["openToAdd"] = .bool(newValue) } }
    var remember: Bool { get { raw["remember"]?.bool ?? true } set { raw["remember"] = .bool(newValue) } }
    var onboarded: Bool { get { raw["onboarded"]?.bool ?? false } set { raw["onboarded"] = .bool(newValue) } }
    /// "system", "light" or "dark"
    var theme: String { get { raw["theme"]?.string ?? "system" } set { raw["theme"] = .string(newValue) } }
    var lastMode: Mode { get { raw["lastMode"]?.string.flatMap(Mode.init) ?? .upi } set { raw["lastMode"] = .string(newValue.rawValue) } }
    func lastAccount(_ mode: Mode) -> String? { raw["lastAccount"]?.object?[mode.rawValue]?.string }
    mutating func setLastAccount(_ mode: Mode, _ id: String?) {
        var all = raw["lastAccount"]?.object ?? [:]
        all[mode.rawValue] = id.map(JSONValue.string) ?? .null
        raw["lastAccount"] = .object(all)
    }
}

/// What Home shows, and in which order. The names are the web app's, so the choice moves with a backup.
enum HomePart: String, CaseIterable, Identifiable {
    case graph, due, limits, recent, accounts, friends, goals
    var id: String { rawValue }
    var label: String { switch self { case .graph: "Spending graph"; case .due: "Bills due"; case .limits: "Category limits"; case .recent: "Recent expenses"; case .accounts: "Balances"; case .friends: "Friends"; case .goals: "Goals" } }
}
struct HomeRow: Equatable, Identifiable {
    var id: HomePart, on: Bool
    static let standard = HomePart.allCases.map { HomeRow(id: $0, on: [.graph, .due, .limits, .recent].contains($0)) }
}
/// The number at the top of Home.
enum Hero: String, CaseIterable, Identifiable {
    case safe, left, spent
    var id: String { rawValue }
    var label: String { switch self { case .safe: "Safe today"; case .left: "Left"; case .spent: "Spent" } }
    var about: String { switch self { case .safe: "What you can spend today and stay within your budget."; case .left: "What's left of this month's budget."; case .spent: "What you have spent this month." } }
}
enum TextSize: String, CaseIterable, Identifiable { case auto, small, standard, large, larger; var id: String { rawValue }; var label: String { self == .auto ? "Automatic" : rawValue.capitalized } }

/// Reminders before bills are due. `before` is how many days ahead, besides the day itself. `asked` hides the offer on Bills.
struct ReminderChoice: Equatable { var on = false, before = 1, time = "09:00", asked = false }

struct AppData: Codable, Equatable {
    var settings = Settings(), categories = AppData.firstCategories, accounts: [Account] = [], entries: [Entry] = [], recurring: [Recurring] = []
    var goals: [Goal] = []
    var flows: [Flow] = [], people: [Person] = []

    static let firstCategories = [("food", "Food", "restaurant", "orange"), ("travel", "Travel", "car", "blue"), ("rent", "Rent", "home", "violet"), ("study", "Study", "book", "aqua"), ("shopping", "Shopping", "bag", "magenta")]
        .enumerated().map { Category(id: $1.0, name: $1.1, icon: $1.2, color: $1.3, order: $0, archived: false, limits: []) }
    func category(_ id: String) -> Category { categories.first { $0.id == id } ?? .unknown }
    var activeCategories: [Category] { categories.filter { !$0.archived }.sorted { $0.order < $1.order } }
    /// Bank accounts first, then cards, each in the person's own order.
    var activeAccounts: [Account] { accounts.filter { !$0.archived }.stableSorted { $0.order < $1.order } }
    /// The account used last with this mode, or the first that fits.
    func usualAccount(_ mode: Mode) -> String? { let can = accounts(for: mode); return can.first { $0.id == settings.lastAccount(mode) }?.id ?? can.first?.id }
    func accounts(for mode: Mode) -> [Account] { accounts.filter { !$0.archived && mode.works(with: $0) }.sorted { $0.order < $1.order } }
}
extension AppData {
    /// Older backups lack the newer lists.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.init(settings: try c.decode(Settings.self, forKey: .settings), categories: try c.decode([Category].self, forKey: .categories), accounts: try c.decode([Account].self, forKey: .accounts),
                  entries: try c.decode([Entry].self, forKey: .entries), recurring: try c.decodeIfPresent([Recurring].self, forKey: .recurring) ?? [], goals: try c.decodeIfPresent([Goal].self, forKey: .goals) ?? [],
                  flows: try c.decodeIfPresent([Flow].self, forKey: .flows) ?? [], people: try c.decodeIfPresent([Person].self, forKey: .people) ?? [])
    }
}
