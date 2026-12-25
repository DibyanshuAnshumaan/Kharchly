import SwiftUI

/// Quick Add, and changing an expense that's already there.
struct ExpenseView: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    var entry: Entry?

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
    @FocusState private var typing: Bool

    private var amount: Paise { Money.paise(raw) }
    private var when: Date { picked ?? entry.map { Dates.moment($0.date, $0.time) } ?? opened }
    /// A friend's share can't be more than the whole.
    private var tooSmall: Bool { amount < (entry?.shares.reduce(0) { $0 + $1.amount } ?? 0) }

    var body: some View {
        let known = Set(store.data.activeCategories.map(\.id))
        let memories = entry == nil && store.data.settings.remember ? Memory.recall(store.data.entries, typed: note, date: store.today, time: Dates.clock(when), usable: { known.contains($0.categoryId) }) : []
        let exact = memories.first { !note.isEmpty && $0.key == Memory.words(note) }
        let chosen = category.isEmpty ? exact?.categoryId ?? "" : category
        NavigationStack {
            VStack(spacing: 10) {
                Spacer(minLength: 0)
                AmountText(raw: raw, fresh: fresh)
                TextField("What was it for?", text: $note).multilineTextAlignment(.center).focused($typing).submitLabel(.done).frame(minHeight: 44)
                    .onChange(of: note) { if note.count > 80 { note = String(note.prefix(80)) } }
                if !memories.isEmpty { suggestions(note.isEmpty ? Array(memories.prefix(3)) : memories) }
                categories(chosen)
                pills
                if !typing { Keypad(raw: $raw, fresh: $fresh) }
                Button { save(chosen) } label: { Text(label(chosen)).fontWeight(.semibold).frame(maxWidth: .infinity, minHeight: 38) }
                    .buttonStyle(.glassProminent).disabled(amount == 0 || chosen.isEmpty || tooSmall)
            }
            .padding(.horizontal, 20).padding(.bottom, 10)
            .background(Look.page)
            .navigationTitle(entry == nil ? "New Expense" : "Edit Expense").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel", systemImage: "xmark") { dismiss() } }
                if let entry { ToolbarItem(placement: .destructiveAction) { Button("Delete", systemImage: "trash", role: .destructive) { dismiss(); store.delete(entry) } } }
            }
        }
        .onAppear(perform: fill)
    }

    private func fill() {
        guard !ready else { return }
        ready = true
        if let entry {
            raw = Money.raw(entry.amount); fresh = true; note = entry.note; category = entry.categoryId; mode = entry.mode; account = entry.accountId
        } else { mode = store.data.settings.lastMode; account = usual(mode) }
    }
    /// The account used last with this mode, or the first that fits.
    private func usual(_ mode: Mode) -> String? {
        let can = store.data.accounts(for: mode)
        return can.first { $0.id == store.data.settings.lastAccount(mode) }?.id ?? can.first?.id
    }
    private func label(_ category: String) -> String { amount == 0 ? "Enter an amount" : category.isEmpty ? "Choose a category" : tooSmall ? "Less than what friends owe" : "Save \(Money.inr(amount))" }

    private func save(_ category: String) {
        guard amount > 0, !category.isEmpty, !tooSmall else { return }
        var e = entry ?? Entry(id: Store.newId(), amount: 0, categoryId: "", note: "", mode: .upi, date: store.today, createdAt: Store.stamp(), time: Dates.clock())
        e.amount = amount; e.categoryId = category; e.note = note.trimmingCharacters(in: .whitespacesAndNewlines); e.mode = mode; e.accountId = mode == .cash ? nil : account
        if let picked { e.date = Dates.today(picked); e.time = Dates.clock(picked) }
        store.save(e, replacing: entry)
        dismiss()
    }
    /// Adds a past expense again. A price typed first takes the place of the usual one.
    private func again(_ m: Memory) {
        let still = store.data.accounts.contains { $0.id == m.accountId && !$0.archived }
        let e = Entry(id: Store.newId(), amount: amount > 0 ? amount : m.amount, categoryId: m.categoryId, note: m.note, mode: m.mode, accountId: m.mode == .cash ? nil : still || m.accountId == nil ? m.accountId : usual(m.mode),
                      date: picked.map { Dates.today($0) } ?? store.today, createdAt: Store.stamp(), time: Dates.clock(picked ?? Date()))
        store.save(e, replacing: nil, quick: true)
        dismiss()
    }

    private func suggestions(_ list: [Memory]) -> some View {
        ScrollView(.horizontal) {
            HStack(spacing: 8) {
                ForEach(list) { m in
                    let price = Money.inr(amount > 0 ? amount : m.amount), about = "\(store.data.category(m.categoryId).name), \(m.mode.short)"
                    Button { again(m) } label: {
                        VStack(alignment: .leading, spacing: 0) { Text(m.note) + Text(" \(price)").bold(); Text(about).font(.caption).foregroundStyle(.secondary) }
                            .font(.subheadline).lineLimit(1).padding(.horizontal, 15).padding(.vertical, 7).background(.fill.tertiary, in: .rect(cornerRadius: 18))
                    }
                    .buttonStyle(.plain).accessibilityLabel("Add \(m.note), \(price), \(about)")
                }
            }
            .frame(minHeight: 50)
        }
        .scrollIndicators(.hidden).scrollClipDisabled().fixedSize(horizontal: false, vertical: true)
    }
    private func categories(_ chosen: String) -> some View {
        // An old expense keeps a category that has been removed since.
        let list = store.data.activeCategories + store.data.categories.filter { $0.archived && $0.id == entry?.categoryId }
        return ScrollView(.horizontal) {
            HStack(spacing: 10) {
                ForEach(list) { c in
                    let on = c.id == chosen
                    Button { category = c.id } label: {
                        VStack(spacing: 5) {
                            Image(systemName: Look.symbol(c.icon)).font(.title3).frame(width: 46, height: 46).foregroundStyle(on ? AnyShapeStyle(Look.page) : AnyShapeStyle(.primary)).background(on ? AnyShapeStyle(Look.color(c.color)) : AnyShapeStyle(.fill.tertiary), in: .circle)
                            Text(c.name).font(.caption).fontWeight(on ? .semibold : .regular).lineLimit(1)
                        }
                        .frame(minWidth: 58)
                    }
                    .buttonStyle(.plain).accessibilityAddTraits(on ? .isSelected : [])
                }
            }
        }
        .scrollIndicators(.hidden).scrollClipDisabled().fixedSize(horizontal: false, vertical: true)
    }
    private var pills: some View {
        HStack(spacing: 10) {
            DatePicker("Date and time", selection: .init(get: { when }, set: { picked = min($0, Date()) }), in: ...max(when, Date()), displayedComponents: entry != nil && entry?.time == nil && picked == nil ? [.date] : [.date, .hourAndMinute]).labelsHidden()
            if entry?.paidBy == nil {
                Menu {
                    ForEach(Mode.allCases) { m in
                        let can = store.data.accounts(for: m)
                        if can.isEmpty { Button { mode = m; account = nil } label: { choice(m.label, on: mode == m) } } else {
                            Menu(m.label) {
                                ForEach(can) { a in Button { mode = m; account = a.id } label: { choice(a.name, on: mode == m && account == a.id) } }
                                Button { mode = m; account = nil } label: { choice("No account", on: mode == m && account == nil) }
                            }
                        }
                    }
                } label: { Text(paidWith).font(.subheadline).lineLimit(1).padding(.horizontal, 14).frame(minHeight: 36).background(.fill.tertiary, in: .capsule).frame(minHeight: 44) }
                    .buttonStyle(.plain).accessibilityLabel("Paid with \(paidWith)")
            }
        }
    }
    private var paidWith: String { [mode.short, store.data.accounts.first { $0.id == account }?.name].compactMap { $0 }.joined(separator: ", ") }
    @ViewBuilder private func choice(_ text: String, on: Bool) -> some View { if on { Label(text, systemImage: "checkmark") } else { Text(text) } }
}
