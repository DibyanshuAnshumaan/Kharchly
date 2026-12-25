import SwiftUI

/// Quick Add, and changing an expense that's already there.
struct ExpenseView: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    var entry: Entry?
    /// The bill this is the payment for.
    var bill: Recurring?

    @State private var raw = ""
    @State private var fresh = false
    @State private var note = ""
    @State private var category = ""
    @State private var mode = Mode.upi
    @State private var account: String?
    /// Empty until the person picks one. A new expense then takes the moment it is saved.
    @State private var picked: Date?
    @State private var opened = Date()
    @State private var ready = false
    @State private var question: Question?
    /// An old expense that no longer pays its bill.
    @State private var unlinked = false
    @FocusState private var typing: Bool

    private var amount: Paise { Money.paise(raw) }
    private var when: Date { picked ?? entry.map { Dates.moment($0.date, $0.time) } ?? opened }
    /// A friend's share can't be more than the whole.
    private var tooSmall: Bool { amount < (entry?.shares.reduce(0) { $0 + $1.amount } ?? 0) }

    var body: some View {
        let known = Set(store.data.activeCategories.map(\.id))
        let memories = entry == nil && bill == nil && store.data.settings.remember ? Memory.recall(store.data.entries, typed: note, date: store.today, time: Dates.clock(when), usable: { known.contains($0.categoryId) }) : []
        let exact = memories.first { !note.isEmpty && $0.key == Memory.words(note) }
        let chosen = category.isEmpty ? exact?.categoryId ?? "" : category
        NavigationStack {
            VStack(spacing: 10) {
                Spacer(minLength: 0)
                AmountText(raw: raw, fresh: fresh)
                Spacer(minLength: 0)
                TextField("Note", text: $note, prompt: Text("What was it for?").foregroundStyle(Look.second)).accessibilityLabel("Note").multilineTextAlignment(.center).focused($typing).submitLabel(.done).frame(minHeight: 44).contentShape(.rect).onTapGesture { typing = true }
                    .onChange(of: note) { if note.count > 80 { note = String(note.prefix(80)) } }
                linked
                if !memories.isEmpty { suggestions(note.isEmpty ? Array(memories.prefix(3)) : memories) }
                CategoryPicker(chosen: chosen, keep: entry?.categoryId) { category = $0 }
                pills
                if !typing { Keypad(raw: $raw, fresh: $fresh, height: 60) }
                MainButton(title: label(chosen)) { save(chosen) }.disabled(amount == 0 || chosen.isEmpty || tooSmall)
            }
            .padding(.horizontal, 20).padding(.bottom, 10)
            .background(Look.page)
            .navigationTitle(bill != nil ? "Log Payment" : entry == nil ? "New Expense" : "Edit Expense").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel", systemImage: "xmark") { dismiss() }.tint(.primary) }
                if let entry { ToolbarItem(placement: .destructiveAction) { Button("Delete", systemImage: "trash", role: .destructive) { dismiss(); store.delete(entry) } } }
            }
        }
        .onAppear(perform: fill)
        .alert("Is this for \(question?.match.rule.name ?? "a bill")?", isPresented: .init(get: { question != nil }, set: { if !$0 { question = nil } }), presenting: question) { q in
            Button("Yes, Mark It Paid") { finish(q.entry, bill: q.match.rule.id, quick: q.quick) }
            Button("No, It's Something Else") { finish(q.entry, quick: q.quick) }
            Button("Cancel", role: .cancel) {}
        } message: { q in
            let r = q.match.rule, t = q.match.target, due = Dates.near(t.due, store.today)
            Text(t.replaces != nil ? "Kharchly already added \(Money.inr(r.amount)) for \(due). Yes replaces it with this expense, so it isn't counted twice." : "\(Money.inr(r.amount)), \(t.due < store.today ? "was due" : "due") \(t.due == store.today ? "today" : due).")
        }
    }
    /// The bill this expense pays, and a way to say it doesn't.
    @ViewBuilder private var linked: some View {
        if let link = entry?.link, !unlinked, let rule = store.data.recurring.first(where: { $0.id == link.ruleId }) {
            Menu { Button("Not for This Bill", systemImage: "xmark") { unlinked = true } } label: { Label("Paid \(rule.name), due \(Dates.near(link.due, store.today))", systemImage: "checkmark.circle").modifier(Pill()) }.buttonStyle(.plain)
        }
    }

    private func fill() {
        guard !ready else { return }
        ready = true
        if let entry {
            raw = Money.raw(entry.amount); fresh = true; note = entry.note; category = entry.categoryId; mode = entry.mode; account = entry.accountId
        } else if let bill {
            raw = Money.raw(bill.amount); fresh = true; note = bill.name; category = bill.categoryId; mode = bill.mode; account = bill.accountId
        } else { mode = store.data.settings.lastMode; account = store.data.usualAccount(mode) }
    }
    private func label(_ category: String) -> String { amount == 0 ? "Enter an amount" : category.isEmpty ? "Choose a category" : tooSmall ? "Less than what friends owe" : "Save \(Money.inr(amount))" }

    private func save(_ category: String) {
        guard amount > 0, !category.isEmpty, !tooSmall else { return }
        var e = entry ?? Entry(id: Store.newId(), amount: 0, categoryId: "", note: "", mode: .upi, date: store.today, createdAt: Store.stamp(), time: Dates.clock())
        e.amount = amount; e.categoryId = category; e.note = note.trimmingCharacters(in: .whitespacesAndNewlines); e.mode = mode; e.accountId = mode == .cash ? nil : account
        if let picked { e.date = Dates.today(picked); e.time = Dates.clock(picked) }
        if entry == nil && bill == nil { check(e, quick: false) } else { finish(e, bill: bill?.id ?? (unlinked ? nil : entry?.link?.ruleId), quick: false) }
    }
    /// Adds a past expense again. A price typed first takes the place of the usual one.
    private func again(_ m: Memory) {
        let still = store.data.accounts.contains { $0.id == m.accountId && !$0.archived }
        let e = Entry(id: Store.newId(), amount: amount > 0 ? amount : m.amount, categoryId: m.categoryId, note: m.note, mode: m.mode, accountId: m.mode == .cash ? nil : still || m.accountId == nil ? m.accountId : store.data.usualAccount(m.mode),
                      date: picked.map { Dates.today($0) } ?? store.today, createdAt: Store.stamp(), time: Dates.clock(picked ?? Date()))
        check(e, quick: true)
    }
    /// A new expense that looks like a bill is asked about, so the bill isn't paid or counted twice.
    private func check(_ e: Entry, quick: Bool) {
        if let match = Bills.suggest(amount: e.amount, categoryId: e.categoryId, note: e.note, date: e.date, entries: store.data.entries, rules: store.data.recurring) { question = Question(match: match, entry: e, quick: quick) } else { finish(e, quick: quick) }
    }
    private func finish(_ e: Entry, bill: String? = nil, quick: Bool) { store.save(e, replacing: entry, bill: bill, quick: quick); dismiss() }

    private func suggestions(_ list: [Memory]) -> some View {
        ScrollView(.horizontal) {
            HStack(spacing: 8) {
                ForEach(list) { m in
                    let price = Money.inr(amount > 0 ? amount : m.amount), about = "\(store.data.category(m.categoryId).name), \(m.mode.short)"
                    Button { again(m) } label: {
                        VStack(alignment: .leading, spacing: 0) { Text(m.note) + Text(" \(price)").bold(); Text(about).font(.caption).foregroundStyle(Look.second) }
                            .font(.subheadline).lineLimit(1).padding(.horizontal, 15).padding(.vertical, 7).background(.fill.tertiary, in: .rect(cornerRadius: 18))
                    }
                    .buttonStyle(.plain).accessibilityLabel("Add \(m.note), \(price), \(about)")
                }
            }
            .frame(minHeight: 50)
        }
        .scrollIndicators(.hidden).scrollClipDisabled().fixedSize(horizontal: false, vertical: true)
    }
    private var pills: some View {
        HStack(spacing: 8) {
            WhenPill(when: when, hasTime: hasTime, picked: $picked)
            if entry?.paidBy == nil { PayPill(mode: $mode, account: $account) }
        }
    }
    /// Expenses added by a bill have a day and no time, until the person picks one.
    private var hasTime: Bool { entry == nil || entry?.time != nil || picked != nil }
}

/// Which bill this looks like, and the expense waiting for the answer.
private struct Question: Identifiable { let id = UUID(); var match: Bills.Match, entry: Entry, quick: Bool }
