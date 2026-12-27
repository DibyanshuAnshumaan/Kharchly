import AppIntents
import SwiftUI
import WidgetKit

/// Keeps the widgets up to date, and takes in what was tapped in them.
@MainActor final class WidgetKeeper {
    static let shared = WidgetKeeper()
    private var store: Store?
    private var waiting: Task<Void, Never>?
    private var last: Glance?
    /// Something has changed since the widgets were last worked out.
    private var stale = false

    func start(_ store: Store) { self.store = store; last = nil; store.changed.append { [weak self] in self?.soon() } }
    /// Nobody sees a widget while the app is open, so that waits until it is left. A reminder can mark a bill paid without opening it, and
    /// then it happens a little later, so a run of quick changes is worked out once.
    private func soon() {
        stale = true
        if UIApplication.shared.applicationState == .active { return }
        waiting?.cancel()
        waiting = Task { try? await Task.sleep(for: .milliseconds(700)); if !Task.isCancelled { await update() } }
    }
    /// The app is being left, so not later but now.
    func hurry() {
        guard stale else { return }
        stale = false; waiting?.cancel()
        let more = UIApplication.shared.beginBackgroundTask()
        Task { await update(); UIApplication.shared.endBackgroundTask(more) }
    }
    func update() async {
        waiting = nil
        guard let store, store.status == .ready else { return }
        stale = false
        let data = store.data, today = store.today, before = last
        let next = await Task.detached(priority: .utility) { () -> Glance? in
            let g = Glance.make(data, today: today)
            if g == before { return nil }
            Shelf.save(g)
            return g
        }.value
        if let next { last = next; WidgetCenter.shared.reloadAllTimelines() }
    }
    /// Adds what was tapped while the app was closed. The amount is looked up here, because a widget may not know it.
    func collect() {
        guard let store, store.status == .ready else { return }
        let taps = Shelf.taps(), undone = Shelf.undone()
        guard !taps.isEmpty || !undone.isEmpty else { return }
        var made: [Entry] = []
        for t in taps where !store.data.entries.contains(where: { $0.id == t.id }) {
            guard Dates.isDate(t.date), Dates.isTime(t.time), let m = Memory.recall(store.index.past, typed: t.usual.id, date: t.date, time: t.time).first(where: { $0.key == t.usual.id }) else { continue }
            let amount = t.usual.amount > 0 ? t.usual.amount : m.amount
            made.append(Entry(id: t.id, amount: amount, categoryId: m.categoryId, note: m.note, mode: m.mode, accountId: m.mode == .cash ? nil : store.data.accounts.contains { $0.id == m.accountId && !$0.archived } ? m.accountId : store.data.usualAccount(m.mode), date: t.date, createdAt: t.at, time: t.time))
        }
        for e in made { store.save(e, replacing: nil, quick: true) }
        for id in undone { if let e = store.data.entries.first(where: { $0.id == id }) { store.delete(e, quietly: true) } }
        if made.count > 1 {
            let ids = Set(made.map(\.id))
            store.notice = .init(text: "Added \(made.count) expenses from your widget, \(Money.inr(made.total))") { [weak store] in for e in store?.data.entries.filter({ ids.contains($0.id) }) ?? [] { store?.delete(e, quietly: true) } }
        }
        // Together, so the widgets never lose sight of an expense that has just moved into the app.
        Task { await store.settle(); if store.failure == nil { Shelf.clear(taps: taps, undone: undone); await update() } }
    }
}

extension Glance {
    /// Everything the widgets need for today and the two weeks after it.
    static func make(_ d: AppData, today: ISODate) -> Glance {
        let costs = Friends.costs(d.entries, Friends.paidBack(d.entries, d.flows)), s = d.settings
        var g = Glance()
        g.accent = s.accent.rawValue; g.hidden = s.lock != nil && !s.openWidgets
        let icons = Dictionary(d.categories.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        // What is usually bought at four times of the day. With amounts hidden they stay out of the widgets' file altogether.
        let known = Set(d.activeCategories.map(\.id)), past = Memory.past(d.entries) { known.contains($0.categoryId) }
        g.usual = times.map { time in
            Memory.recall(past, typed: "", date: today, time: time, most: 4).map { m in
                let c = icons[m.categoryId] ?? .unknown
                return Usual(id: m.key, note: m.note, amount: g.hidden ? 0 : m.amount, symbol: Look.symbol(c.icon), color: c.color)
            }
        }
        if g.hidden { return g }
        let months = Set((0..<14).map { Dates.month(Dates.add(today, days: $0)) }), near = Dictionary(uniqueKeysWithValues: months.map { ($0, costs.within($0)) })
        g.days = (0..<14).map { n in
            let day = Dates.add(today, days: n), month = Dates.month(day), caught = Bills.catchUp(d.recurring, today: day, now: 0)
            // Bills that will have been added by themselves by then count as spent.
            let changed = Dictionary(caught.rules.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a }), here = (near[month] ?? []) + caught.entries.within(month), all = d.recurring.map { changed[$0.id] ?? $0 }
            let budget = Budget.amount(s.budgets, in: month), safe = Budget.safe(budget: budget ?? 0, entries: here, rules: all, today: day, holdBills: s.holdBills)
            return Day(date: day, spent: safe.spent, held: safe.held, daysLeft: safe.daysLeft, budget: budget)
        }
        let bills = Bills.soonest(d.recurring, today: today, through: Dates.add(today, days: 40)).map { b in
            let c = icons[b.rule.categoryId] ?? .unknown
            return Bill(id: b.rule.id, name: b.rule.name, symbol: Look.symbol(c.icon), color: c.color, date: b.date, auto: b.rule.auto, amount: b.rule.amount)
        }
        let month = Dates.month(today), cards = [month, Dates.shift(month, 1)].flatMap { Cards.inMonth($0, d, today: today) }.filter { $0.state != .paid }.map { Bill(id: "card \($0.id)", name: "\($0.account.name) bill", symbol: "creditcard", color: "magenta", date: $0.date, auto: false, amount: $0.left) }
        g.bills = Array((bills + cards).stableSorted { $0.date < $1.date }.prefix(8))
        return g
    }
}

/// What Siri, Spotlight and the Shortcuts app can offer.
struct KharchlyShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: OpenQuickAdd(), phrases: ["Add an expense in \(.applicationName)", "Open Quick Add in \(.applicationName)"], shortTitle: "Add Expense", systemImageName: "plus.circle")
    }
}

/// How the widgets look, and how to put them on the Home Screen.
struct WidgetsView: View {
    @Environment(Store.self) private var store
    @Environment(\.dynamicTypeSize) private var size
    @State private var glance: Glance?
    var body: some View {
        let hour = Calendar.current.component(.hour, from: Date())
        List {
            Group {
                Section {
                    if let g = glance {
                        // On one line only while there is room for both.
                        ViewThatFits(in: .horizontal) { HStack(spacing: 14) { pair(g) }; VStack(spacing: 14) { pair(g) } }.frame(maxWidth: .infinity)
                        face(UsualFace(list: g.usual(at: hour), wide: true, hidden: g.hidden, just: nil).allowsHitTesting(false).accessibilityElement(children: .ignore).accessibilityLabel("The Quick Add widget"), wide: true).frame(maxWidth: .infinity)
                    }
                } footer: { Text("Quick Add shows what you usually buy at that time of day. One tap adds it, and Undo takes it back.") }
                Section("On the Home Screen") { step(1, "Press and hold an empty spot on your Home Screen."); step(2, "Tap Edit, then Add Widget."); step(3, "Search for Kharchly and pick one.") }
                Section { step(1, "Press and hold the Lock Screen, then tap Customise."); step(2, "Tap below the clock and choose Kharchly.") } header: { Text("On the Lock Screen") } footer: { Text("Control Centre and the Action button can open Quick Add too: look for Add Expense when you edit them.") }
                if store.data.settings.lock != nil { Section { Toggle("Show amounts outside the app", isOn: store.setting(\.openWidgets)) } footer: { Text("App Lock is on, so widgets and bill reminders leave out amounts unless you allow them here. Then anyone who sees your screen can read them.") } }
            }
            .listRowBackground(Look.card)
        }
        .kharchlyPage().navigationTitle("Widgets").navigationBarTitleDisplayMode(.inline)
        .task(id: ObjectIdentifier(store.index)) { let d = store.data, today = store.today; glance = await Task.detached { Glance.make(d, today: today) }.value }
    }
    @ViewBuilder private func pair(_ g: Glance) -> some View {
        face(Group { if g.hidden { FaceNote.locked } else if let day = g.days.first { SafeFace(day: day) } })
        face(Group { if g.hidden { FaceNote.locked } else { BillsFace(bills: g.bills, today: store.today, wide: false) } })
    }
    private func face(_ content: some View, wide: Bool = false) -> some View {
        content.padding(15).frame(width: wide ? nil : 145, height: 145).frame(maxWidth: wide ? 330 : nil).background(Look.page, in: .rect(cornerRadius: 24)).dynamicTypeSize(...DynamicTypeSize.xLarge)
    }
    private func step(_ n: Int, _ text: String) -> some View { HStack(alignment: .firstTextBaseline, spacing: 12) { Text("\(n)").font(.subheadline.weight(.semibold)).foregroundStyle(Look.accent); Text(text) }.accessibilityElement(children: .combine) }
}
