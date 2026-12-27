import Foundation
import Observation

/// Everything the app knows, and the only place that changes it. Kept on this iPhone in one file.
@MainActor @Observable
final class Store {
    enum Status { case loading, ready, broken }
    struct Notice: Identifiable { let id = UUID(); var text: String; var button = "Undo"; var undo: (@MainActor () -> Void)? }

    private(set) var status = Status.loading
    private(set) var today = Dates.today()
    private(set) var data = AppData() { didSet { recount() } }
    /// Expenses at what they cost the person, after what friends have paid back.
    private(set) var costs: [Entry] = []
    private(set) var paidBack: [String: Paise] = [:]
    private(set) var index = Index()
    /// The few settings the outermost view needs, so that it stays out of every other change.
    struct Frame: Equatable { var onboarded = false, theme = "system", text = TextSize.auto }
    private(set) var frame = Frame()
    var notice: Notice?
    var failure: String?

    let file: URL
    /// Pictures of receipts, apart from everything else.
    let receipts: Receipts
    @ObservationIgnored private let writer: Writer
    @ObservationIgnored private var changes = 0
    @ObservationIgnored private var saving: Task<Void, Never>?
    /// Called after every change and every new day, to bring the reminders up to date.
    @ObservationIgnored var changed: [() -> Void] = []
    /// Only for tests and pictures: a day to stand still on.
    @ObservationIgnored private let fixedDay: ISODate?
    /// Holds the recovery code, so it isn't written into the file. True once it is really in there.
    @ObservationIgnored private let safe: Safe
    @ObservationIgnored private var kept = false

    init(file: URL = URL.applicationSupportDirectory.appending(path: "kharchly.json"), day: ISODate? = nil) {
        self.file = file; writer = Writer(file: file); fixedDay = day; safe = Safe(account: day == nil ? "code" : file.path); receipts = Receipts(file.deletingPathExtension().appendingPathExtension("receipts"))
        if let day { today = day }
    }

    // ----- opening -----
    func open() {
        guard status == .loading else { refresh(); return }
        do {
            // A keychain outlives a deleted app. With no file there is nothing it belongs to.
            if FileManager.default.fileExists(atPath: file.path) { data = unlocked(try JSONDecoder().decode(AppData.self, from: Data(contentsOf: file))) } else { _ = safe.keep(nil) }
            status = .ready
            refresh()
        } catch let e as CocoaError where e.code == .fileReadNoPermission {
            // The iPhone is still locked. This is tried again when the app comes to the front.
        } catch {
            // Never write over a file that can't be read. The person can save it first.
            status = .broken
        }
    }
    /// After a file that can't be read: puts it aside under another name and begins empty.
    func startAgain() {
        do {
            try FileManager.default.moveItem(at: file, to: file.deletingLastPathComponent().appending(path: "\(Self.aside)\(Int(Date().timeIntervalSince1970)).json"))
            data = AppData(); status = .ready; refresh()
        } catch { failure = "Couldn't start again: \(error.localizedDescription)" }
    }
    /// Puts the recovery code back in its place.
    private func unlocked(_ read: AppData) -> AppData {
        var d = read
        guard let cloud = d.settings.cloud else { return d }
        if cloud.code.isEmpty {
            // On a new iPhone, set up from an iCloud backup, the file is here and the code isn't.
            if let code = safe.read() { d.settings.cloud?.code = code; kept = true } else { d.settings.cloud = nil; d.settings.needsCode = true }
        } else if safe.keep(cloud.code) {
            // From before version 0.4.0, when the code was in the file.
            kept = true; write(d)
        }
        return d
    }
    /// Adds bills that came due while the app was closed. Safe to run at any time.
    func refresh() {
        if status == .loading { open(); return }
        guard status == .ready else { return }
        let now = fixedDay ?? Dates.today()
        if now != today { today = now }
        let caught = Bills.catchUp(data.recurring, today: today, now: Self.stamp())
        guard !caught.rules.isEmpty else { tell(); return }
        commit { d in
            let known = Set(d.entries.map(\.id))
            d.entries += caught.entries.filter { !known.contains($0.id) }
            for r in caught.rules { d.put(r) }
        }
        if let one = caught.entries.first {
            let sum = Money.inr(caught.entries.total)
            notice = Notice(text: caught.entries.count == 1 ? "Added \(one.note), \(sum)" : "Added \(caught.entries.count) recurring expenses, \(sum)")
        }
    }
    private func recount() {
        paidBack = Friends.paidBack(data.entries, data.flows); costs = Friends.costs(data.entries, paidBack); index = Index(data, costs)
        let tone = Tone.shared, s = data.settings
        if tone.accent != s.accent { tone.accent = s.accent }
        if tone.hours != s.hours { tone.hours = s.hours; Clock.forget() }
        if tone.effects != s.effects { tone.effects = s.effects }
        let now = Frame(onboarded: s.onboarded, theme: s.theme, text: s.text)
        if frame != now { frame = now }
    }
    private func tell() { for c in changed { c() } }

    // ----- changing -----
    /// Updates the screen at once and saves right behind it.
    func commit(_ change: (inout AppData) -> Void) {
        var next = data
        change(&next)
        guard next != data else { return }
        let code = next.settings.cloud?.code
        if code != data.settings.cloud?.code { kept = safe.keep(code); if code != nil { next.settings.needsCode = false } }
        data = next
        write(next)
        tell()
    }
    private func write(_ whole: AppData) {
        var next = whole
        if kept, next.settings.cloud != nil { next.settings.cloud?.code = "" }
        changes += 1
        let number = changes
        saving = Task {
            // A newer change holds this one too, so only the last of a quick run is written.
            if number < changes { return }
            do { try await writer.write(next, number: number) } catch { failure = "Your last change isn't saved yet. Check that this iPhone has free storage, then change anything to try again." }
        }
    }
    /// Waits until everything so far is on the phone's storage.
    func settle() async { await saving?.value }

    // ----- expenses -----
    /// `bill` is the recurring expense this pays. A new expense also becomes the starting point for the next one.
    /// `quick` is for one saved with a single tap: it offers to take it back.
    /// `pictures` are its receipts, where the person looked at them.
    func save(_ draft: Entry, replacing old: Entry?, bill: String? = nil, quick: Bool = false, friends: [Person] = [], pictures: [URL]? = nil) {
        let before = costs, month = Dates.month(today)
        let plan = Bills.plan(draft, old: old, ruleId: bill, entries: data.entries, rules: data.recurring), entry = plan.entry, whole = data.entries
        commit { d in
            d.entries.removeAll { plan.drop.contains($0.id) }
            d.put(entry)
            for r in plan.rules { d.put(r) }
            // Friends typed in while splitting are only kept if they ended up in it.
            for p in friends where (p.id == entry.paidBy || entry.shares.contains { $0.personId == p.id }) && !d.people.contains(where: { $0.id == p.id }) { d.people.append(p) }
            if old == nil && !quick && entry.paidBy == nil {
                d.settings.lastMode = entry.mode
                if entry.mode != .cash { d.settings.setLastAccount(entry.mode, entry.accountId) }
            }
        }
        let replaced = whole.filter { plan.drop.contains($0.id) }
        if let pictures { receipts.set(pictures, for: entry.id) }
        for id in plan.drop { receipts.hand(from: id, to: entry.id) }
        let rule = entry.link.flatMap { l in l.ruleId == old?.link?.ruleId ? nil : plan.rules.first { $0.id == l.ruleId } }
        if !plan.rules.isEmpty { refresh() } // a recharge logged for an old date may already be due again
        var parts: [String] = []
        if old == nil && !(quick && rule != nil) { parts.append("Added \(quick ? "\(entry.note), " : "")\(Money.inr(entry.amount))") }
        if let rule { parts.append("\(rule.name) is marked paid, next due \(Dates.near(Bills.nextOpen(rule), today))") }
        // An amount entered later already holds this expense, so the account doesn't move. Say so, or it looks broken.
        if let place = Balance.paidFrom(entry), let start = Balance.opening(place, data), !Balance.happenedAfter(entry, start), old == nil || Balance.paidFrom(old!) != place || old!.date != entry.date || old!.time != entry.time {
            parts.append("\(name(of: place)) stays as it is, because you entered its amount after this")
        }
        if Dates.month(entry.date) == month, let l = Budget.mention(data.categories, entry.categoryId, before: before, after: costs, in: month) {
            parts.append(l.left < 0 ? "\(l.category.name) is \(Money.inr(-l.left)) over its limit" : "\(l.category.name) has \(Money.inr(l.left)) left of its limit")
        }
        guard !parts.isEmpty else { return }
        var done = Notice(text: parts.joined(separator: ". "))
        if quick {
            done.undo = { [weak self] in
                // An expense that a bill had added by itself, and that this payment took the place of, comes back with its receipts.
                for old in replaced { self?.receipts.hand(from: entry.id, to: old.id) }
                self?.delete(entry, quietly: true)
                if !replaced.isEmpty { self?.commit { d in for old in replaced { d.put(old) } } }
            }
        } else if let rule, rule.amount != entry.amount {
            done.button = "Set bill to \(Money.inr(entry.amount))"
            done.undo = { [weak self] in self?.commit { d in if var r = d.recurring.first(where: { $0.id == rule.id }) { r.amount = entry.amount; d.put(r) } } }
        }
        notice = done
    }
    /// Deleting the payment for a recurring expense makes that expense due again.
    func delete(_ entry: Entry, quietly: Bool = false) {
        let rule = entry.link.flatMap { l in data.recurring.first { $0.id == l.ruleId } }
        let back = rule.flatMap { r in entry.link.map { Bills.unpay(r, $0) } }, reopened = back != nil && back != rule
        commit { d in
            d.entries.removeAll { $0.id == entry.id }
            if reopened, let back { d.put(back) }
        }
        receipts.hide(entry.id)
        if quietly { notice = Notice(text: "Not added"); return }
        notice = Notice(text: reopened ? "Expense deleted. \(back!.name) is due \(Dates.near(Bills.nextOpen(back!), today)) again" : "Expense deleted") { [weak self] in
            self?.receipts.bring(entry.id)
            self?.commit { d in
                d.put(entry)
                guard reopened, let rule, var now = d.recurring.first(where: { $0.id == rule.id }) else { return }
                now.start = rule.start; now.processedThrough = rule.processedThrough; d.put(now)
                d.entries.removeAll { $0.id == "bill:\(rule.id):\(entry.link!.due)" } // in case it was added again meanwhile
            }
        }
    }

    // ----- bills -----
    /// Logs the payment as it usually is: the same amount and account, now. Undo takes it back.
    func markPaid(_ rule: Recurring) {
        save(Entry(id: Self.newId(), amount: rule.amount, categoryId: rule.categoryId, note: rule.name, mode: rule.mode, accountId: rule.accountId, date: today, createdAt: Self.stamp(), time: Dates.clock()), replacing: nil, bill: rule.id, quick: true)
    }
    func save(_ rule: Recurring) { commit { $0.put(rule) }; refresh() }
    /// Leaves out the next due date.
    func skip(_ rule: Recurring) {
        let after = Bills.skip(rule)
        commit { $0.put(after) }
        notice = Notice(text: "Skipped \(Dates.near(Bills.nextOpen(rule), today)). \(rule.name) is next due \(Dates.near(Bills.nextOpen(after), today))") { [weak self] in self?.save(rule) }
    }
    /// Expenses it already added stay.
    func delete(_ rule: Recurring) {
        commit { $0.recurring.removeAll { $0.id == rule.id } }
        notice = Notice(text: "\(rule.name) deleted") { [weak self] in self?.save(rule) }
    }

    // ----- accounts, and money between them -----
    func name(of place: String?) -> String { place == Balance.cash ? "Cash" : data.accounts.first { $0.id == place }?.name ?? "Removed account" }
    private func opening(_ amount: Paise) -> Opening { Opening(amount: amount, date: today, time: Dates.clock(), setAt: Self.stamp()) }
    /// Sets what a place holds right now, or nothing to stop keeping count.
    func setBalance(_ place: String, _ amount: Paise?) {
        let start = amount.map(opening)
        commit { d in if place == Balance.cash { d.settings.cashOpening = start } else if let i = d.accounts.firstIndex(where: { $0.id == place }) { d.accounts[i].opening = start } }
    }
    /// Adds an account, or changes one. Moving between bank account and credit card starts the balance afresh,
    /// because one counts what's held and the other what's owed.
    func save(_ account: Account, replacing old: Account?, balance: Paise?) {
        var next = account
        if let old, old.isCard == account.isCard { next.opening = old.opening } else { next.opening = balance.map(opening) }
        if old == nil { next.order = (data.accounts.map(\.order).max() ?? -1) + 1 }
        commit { d in if let i = d.accounts.firstIndex(where: { $0.id == next.id }) { d.accounts[i] = next } else { d.accounts.append(next) } }
    }
    /// One still used by an expense is hidden rather than erased, so old expenses keep its name.
    func remove(_ account: Account) {
        let id = account.id
        commit { d in
            guard let i = d.accounts.firstIndex(where: { $0.id == id }) else { return }
            if d.entries.contains(where: { $0.accountId == id }) || d.recurring.contains(where: { $0.accountId == id }) || d.flows.contains(where: { $0.from == id || $0.to == id }) { d.accounts[i].archived = true } else { d.accounts.remove(at: i) }
        }
        notice = Notice(text: "\(account.name) removed") { [weak self] in self?.commit { d in if let i = d.accounts.firstIndex(where: { $0.id == id }) { d.accounts[i] = account } else { d.accounts.append(account) } } }
    }
    func save(_ flow: Flow, replacing old: Flow?) {
        commit { d in if let i = d.flows.firstIndex(where: { $0.id == flow.id }) { d.flows[i] = flow } else { d.flows.append(flow) } }
        if let id = flow.personId, let friend = data.people.first(where: { $0.id == id })?.name {
            let net = standing(with: id)
            notice = Notice(text: net == 0 ? "You and \(friend) are settled up" : net > 0 ? "\(friend) still owes you \(Money.inr(net))" : "You still owe \(friend) \(Money.inr(-net))")
        } else if old == nil { notice = Notice(text: "\(flow.from == nil ? "Added" : "Moved") \(Money.inr(flow.amount)) to \(name(of: flow.to))") }
    }
    func delete(_ flow: Flow) {
        commit { $0.flows.removeAll { $0.id == flow.id } }
        notice = Notice(text: "Deleted") { [weak self] in self?.commit { d in if !d.flows.contains(where: { $0.id == flow.id }) { d.flows.append(flow) } } }
    }
    /// Chooses the card for credit card expenses that were saved without one.
    func put(_ loose: [Entry], on card: Account) {
        let ids = Set(loose.map(\.id))
        commit { d in for i in d.entries.indices where ids.contains(d.entries[i].id) { d.entries[i].accountId = card.id } }
        notice = Notice(text: "Added to \(card.name)") { [weak self] in self?.commit { d in for e in loose where d.entries.contains(where: { $0.id == e.id }) { d.put(e) } } }
    }

    // ----- friends -----
    /// Above zero they owe you, below zero you owe them.
    func standing(with id: String) -> Paise { index.tabs[id]?.net ?? 0 }
    func save(_ person: Person) { commit { d in if let i = d.people.firstIndex(where: { $0.id == person.id }) { d.people[i] = person } else { d.people.append(person) } } }
    /// One who shares an expense is hidden rather than erased, so the expense keeps the name.
    func remove(_ person: Person) {
        let id = person.id
        commit { d in
            guard let i = d.people.firstIndex(where: { $0.id == id }) else { return }
            if d.entries.contains(where: { e in e.paidBy == id || e.shares.contains { $0.personId == id } }) || d.flows.contains(where: { $0.personId == id }) { d.people[i].archived = true } else { d.people.remove(at: i) }
        }
        notice = Notice(text: "\(person.name) removed") { [weak self] in self?.save(person) }
    }

    // ----- goals -----
    func save(_ goal: Goal) { commit { d in if let i = d.goals.firstIndex(where: { $0.id == goal.id }) { d.goals[i] = goal } else { d.goals.append(goal) } } }
    func move(_ amount: Paise) -> GoalMove { GoalMove(id: Self.newId(), amount: amount, date: today, createdAt: Self.stamp()) }
    func delete(_ goal: Goal) {
        commit { $0.goals.removeAll { $0.id == goal.id } }
        notice = Notice(text: "\(goal.name) deleted") { [weak self] in self?.save(goal) }
    }

    // ----- categories -----
    func save(_ category: Category) {
        commit { d in
            if let i = d.categories.firstIndex(where: { $0.id == category.id }) { d.categories[i] = category; return }
            var new = category; new.order = (d.categories.map(\.order).max() ?? -1) + 1; d.categories.append(new)
        }
    }
    /// One that has been used is hidden rather than erased, so old expenses keep it.
    func remove(_ category: Category) {
        let id = category.id
        commit { d in
            guard let i = d.categories.firstIndex(where: { $0.id == id }) else { return }
            if d.entries.contains(where: { $0.categoryId == id }) || d.recurring.contains(where: { $0.categoryId == id }) { d.categories[i].archived = true } else { d.categories.remove(at: i) }
        }
        notice = Notice(text: "\(category.name) removed") { [weak self] in self?.save(category) }
    }
    func order(_ categories: [Category]) { commit { d in for (n, c) in categories.enumerated() { if let i = d.categories.firstIndex(where: { $0.id == c.id }) { d.categories[i].order = n } } } }

    /// Back to an empty app. For a forgotten PIN.
    func eraseAll() {
        commit { $0 = AppData() }; receipts.removeAll(); notice = nil
        // And what is easily forgotten: a damaged file that was put aside, spreadsheets made for sharing, and taps still waiting in the widgets.
        let folder = file.deletingLastPathComponent()
        for name in (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? [] where name.hasPrefix(Self.aside) { try? FileManager.default.removeItem(at: folder.appending(path: name)) }
        Picture.tidy(); try? FileManager.default.removeItem(at: Workbook.folder); Shelf.empty()
    }
    private static let aside = "kharchly-unreadable-"

    func setBudget(_ amount: Paise) { commit { $0.settings.budgets = Budget.setting($0.settings.budgets, from: Dates.month(today), to: amount) } }
    /// Replaces everything with what a backup holds.
    func restore(_ backup: AppData, saying text: String = "Backup imported", cloud: CloudPlan? = nil) {
        var next = backup
        for key in ["phone", "lock", "cloud"] { next.settings[key] = data.settings[key] } // what suits this iPhone stays
        if let cloud { next.settings.cloud = cloud }
        commit { $0 = next }
        refresh()
        notice = Notice(text: text)
    }

    static func stamp() -> Int { Int(Date().timeIntervalSince1970 * 1000) }
    static func newId() -> String { UUID().uuidString.lowercased() }
}

extension AppData {
    mutating func put(_ e: Entry) { if let i = entries.firstIndex(where: { $0.id == e.id }) { entries[i] = e } else { entries.append(e) } }
    mutating func put(_ r: Recurring) { if let i = recurring.firstIndex(where: { $0.id == r.id }) { recurring[i] = r } else { recurring.append(r) } }
}

/// Writes one after another, away from the screen. An older change never lands on top of a newer one.
private actor Writer {
    private let file: URL
    private var last = 0
    init(file: URL) { self.file = file }
    func write(_ data: AppData, number: Int) throws {
        guard number > last else { return }
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        // Atomic: a phone that dies halfway keeps the old file whole. Protected: it can only be read while the iPhone is unlocked.
        try JSONEncoder().encode(data).write(to: file, options: [.atomic, .completeFileProtectionUnlessOpen])
        last = number
    }
}
