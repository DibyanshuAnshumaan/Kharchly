import Foundation
import Observation

/// Everything the app knows, and the only place that changes it. Kept on this iPhone in one file.
@MainActor @Observable
final class Store {
    enum Status { case loading, ready, broken }
    struct Notice: Identifiable { let id = UUID(); var text: String; var undo: (@MainActor () -> Void)? }

    private(set) var status = Status.loading
    private(set) var today = Dates.today()
    private(set) var data = AppData() { didSet { recount() } }
    /// Expenses at what they cost the person, after what friends have paid back.
    private(set) var costs: [Entry] = []
    private(set) var paidBack: [String: Paise] = [:]
    var notice: Notice?
    var failure: String?

    let file: URL
    @ObservationIgnored private let writer: Writer
    @ObservationIgnored private var changes = 0
    /// Only for tests and pictures: a day to stand still on.
    @ObservationIgnored private let fixedDay: ISODate?

    init(file: URL = URL.applicationSupportDirectory.appending(path: "kharchly.json"), day: ISODate? = nil) {
        self.file = file; writer = Writer(file: file); fixedDay = day
        if let day { today = day }
    }

    // ----- opening -----
    func open() {
        guard status == .loading else { refresh(); return }
        do {
            if FileManager.default.fileExists(atPath: file.path) { data = try JSONDecoder().decode(AppData.self, from: Data(contentsOf: file)) }
            status = .ready
            refresh()
        } catch {
            // Never write over a file that can't be read. The person can save it first.
            status = .broken
        }
    }
    /// After a file that can't be read: puts it aside under another name and begins empty.
    func startAgain() {
        do {
            try FileManager.default.moveItem(at: file, to: file.deletingLastPathComponent().appending(path: "kharchly-unreadable-\(Int(Date().timeIntervalSince1970)).json"))
            data = AppData(); status = .ready; refresh()
        } catch { failure = "Couldn't start again: \(error.localizedDescription)" }
    }
    /// Adds bills that came due while the app was closed. Safe to run at any time.
    func refresh() {
        guard status == .ready else { return }
        let now = fixedDay ?? Dates.today()
        if now != today { today = now }
        let caught = Bills.catchUp(data.recurring, today: today, now: Self.stamp())
        guard !caught.rules.isEmpty else { return }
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
    private func recount() { paidBack = Friends.paidBack(data.entries, data.flows); costs = Friends.costs(data.entries, paidBack) }

    // ----- changing -----
    /// Updates the screen at once and saves right behind it.
    func commit(_ change: (inout AppData) -> Void) {
        var next = data
        change(&next)
        guard next != data else { return }
        data = next
        changes += 1
        let number = changes
        Task {
            do { try await writer.write(next, number: number) } catch { failure = "Your last change isn't saved yet. Check that this iPhone has free storage, then change anything to try again." }
        }
    }
    /// Waits until everything so far is on the phone's storage.
    func settle() async { await writer.settle() }

    /// A new expense also becomes the starting point for the next one. `quick` is for one saved with a single tap: it offers to take it back.
    func save(_ entry: Entry, replacing old: Entry?, quick: Bool = false) {
        let before = costs, month = Dates.month(today)
        let edited = Bills.edited(entry, rules: data.recurring)
        commit { d in
            d.put(edited.entry)
            if let rule = edited.rule { d.put(rule) }
            if old == nil && !quick {
                d.settings.lastMode = entry.mode
                if entry.mode != .cash { d.settings.setLastAccount(entry.mode, entry.accountId) }
            }
        }
        var parts: [String] = []
        if old == nil { parts.append("Added \(quick ? "\(entry.note), " : "")\(Money.inr(entry.amount))") }
        if Dates.month(entry.date) == month, let l = Budget.mention(data.categories, entry.categoryId, before: before, after: costs, in: month) {
            parts.append(l.left < 0 ? "\(l.category.name) is \(Money.inr(-l.left)) over its limit" : "\(l.category.name) has \(Money.inr(l.left)) left of its limit")
        }
        guard !parts.isEmpty else { return }
        var done = Notice(text: parts.joined(separator: ". "))
        if quick { done.undo = { [weak self] in self?.delete(entry, quietly: true) } }
        notice = done
    }
    /// Deleting the payment for a recurring expense makes that expense due again.
    func delete(_ entry: Entry, quietly: Bool = false) {
        let rule = entry.link.flatMap { l in data.recurring.first { $0.id == l.ruleId } }
        commit { d in
            d.entries.removeAll { $0.id == entry.id }
            if let rule, let link = entry.link { d.put(Bills.unpay(rule, link)) }
        }
        if quietly { notice = Notice(text: "Not added"); return }
        var done = Notice(text: "Expense deleted")
        done.undo = { [weak self] in
            self?.commit { d in
                d.put(entry)
                if let rule { d.put(rule) }
            }
        }
        notice = done
    }
    func setBudget(_ amount: Paise) { commit { $0.settings.budgets = Budget.setting($0.settings.budgets, from: Dates.month(today), to: amount) } }
    /// Replaces everything with what a backup holds.
    func restore(_ backup: AppData) {
        commit { $0 = backup }
        refresh()
        notice = Notice(text: "Backup imported")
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
        // Atomic: a phone that dies halfway keeps the old file whole.
        try JSONEncoder().encode(data).write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        last = number
    }
    func settle() {}
}
