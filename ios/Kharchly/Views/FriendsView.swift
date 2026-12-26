import SwiftUI

/// A friend's first letter, on a plain round.
struct Avatar: View {
    var name: String
    @ScaledMetric(relativeTo: .body) private var size = 38
    var body: some View { Text(name.prefix(1).uppercased()).font(.body.weight(.semibold)).foregroundStyle(Look.accent).frame(width: size, height: size).background(.fill.tertiary, in: .circle).accessibilityHidden(true) }
}

/// One friend and one amount: what they owe you, or what you owe them.
struct FriendRow: View {
    var person: Person, net: Paise
    var body: some View {
        HStack(spacing: 12) {
            Avatar(name: person.name)
            VStack(alignment: .leading, spacing: 1) { Text(person.name).lineLimit(1); Text(net > 0 ? "Owes you" : net < 0 ? "You owe" : "Settled up").font(.subheadline).foregroundStyle(Look.second) }
            Spacer(minLength: 8)
            if net != 0 { Text(Money.inr(abs(net))) }
        }
        .accessibilityElement(children: .combine)
    }
    /// Everyone who isn't hidden, the biggest amounts first.
    @MainActor static func all(_ store: Store) -> [(person: Person, net: Paise)] {
        let tabs = Friends.tabs(store.data.entries, store.data.flows)
        return store.data.people.filter { !$0.archived }.map { (person: $0, net: tabs[$0.id]?.net ?? 0) }
            .stableSorted { a, b in abs(a.net) != abs(b.net) ? abs(a.net) > abs(b.net) : a.person.createdAt < b.person.createdAt }
    }
}

struct FriendView: View {
    @Environment(Store.self) private var store
    @Environment(Router.self) private var router
    var id: String

    private struct Item: Identifiable {
        enum What { case debt(Friends.Debt, yours: Bool), flow(Flow) }
        var id: String, date: ISODate, at: String, what: What
    }
    var body: some View {
        if let person = store.data.people.first(where: { $0.id == id && !$0.archived }) { page(person) } else { Look.page.ignoresSafeArea().onAppear { router.places.removeAll { $0 == "friend:\(id)" } } }
    }
    private func page(_ person: Person) -> some View {
        let tab = Friends.tabs(store.data.entries, store.data.flows)[id] ?? Friends.Tab(), net = tab.net, name = person.name
        let bank = store.data.activeAccounts.first { !$0.isCard }?.id ?? Balance.cash
        return List {
            PlainSection {
                VStack(alignment: .leading, spacing: 6) {
                    if net == 0 {
                        Text("All settled up").font(.title3.bold())
                        Text("Neither of you owes the other anything.").font(.subheadline).foregroundStyle(Look.second)
                    } else {
                        Text(net > 0 ? "\(name) owes you" : "You owe \(name)").font(.subheadline.weight(.medium)).foregroundStyle(Look.second)
                        BigAmount(amount: abs(net), danger: false)
                        MainButton(title: net > 0 ? "Got Money Back" : "Pay Back") { router.show(net > 0 ? .flow(nil, from: nil, to: bank, friend: id) : .flow(nil, from: bank, to: nil, friend: id)) }.padding(.top, 10)
                    }
                    HStack(spacing: 10) {
                        WideButton(title: "I Paid", symbol: "arrow.up") { router.show(.shared(id, theyPaid: false)) }
                        WideButton(title: "\(name) Paid", symbol: "arrow.down") { router.show(.shared(id, theyPaid: true)) }
                    }
                    .padding(.top, 6)
                }
            }
            ForEach(days(tab), id: \.date) { day in
                Section { ForEach(day.items) { row($0, name) } } header: { Text(Dates.day(day.date, today: store.today)).foregroundStyle(Look.second) }
            }
            .listRowBackground(Look.card)
        }
        .listSectionSpacing(.compact).kharchlyPage()
        .navigationTitle(name).navigationBarTitleDisplayMode(.inline)
        .toolbar { ToolbarItem(placement: .topBarTrailing) { Button("Edit") { router.show(.person(person)) }.tint(.primary) } }
    }
    private func days(_ tab: Friends.Tab) -> [(date: ISODate, items: [Item])] {
        func at(_ date: ISODate, _ time: String?, _ created: Int) -> String { "\(date) \(time ?? "     ") \(String(format: "%015d", created))" }
        func debts(_ list: [Friends.Debt], _ yours: Bool) -> [Item] { list.map { Item(id: "\($0.entry.id)\(yours)", date: $0.entry.date, at: at($0.entry.date, $0.entry.time, $0.entry.createdAt), what: .debt($0, yours: yours)) } }
        let all = debts(tab.theirs, false) + debts(tab.yours, true) + tab.paid.map { Item(id: $0.id, date: $0.date, at: at($0.date, $0.time, $0.createdAt), what: .flow($0)) }
        var out: [(date: ISODate, items: [Item])] = []
        for i in all.stableSorted({ $0.at > $1.at }) { if out.last?.date == i.date { out[out.count - 1].items.append(i) } else { out.append((i.date, [i])) } }
        return out
    }
    @ViewBuilder private func row(_ i: Item, _ name: String) -> some View {
        switch i.what {
        case .flow(let f):
            Button { router.show(.flow(f, from: f.from, to: f.to, friend: id)) } label: { FlowRow(flow: f, place: f.to ?? f.from ?? "") }.buttonStyle(.plain).swipeActions { Button("Delete", systemImage: "trash", role: .destructive) { store.delete(f) } }
        case .debt(let d, let yours):
            let c = store.data.category(d.entry.categoryId), state = d.left == 0 ? "settled" : d.left < d.amount ? "\(Money.inr(d.left)) left" : "not settled yet"
            Button { router.show(.expense(d.entry)) } label: {
                HStack(spacing: 12) {
                    IconBadge(icon: c.icon, color: c.color)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(d.entry.note.isEmpty ? c.name : d.entry.note).lineLimit(1)
                        Text(yours ? "\(name) paid, \(state)" : "You paid \(Money.inr(d.entry.amount)), \(state)").font(.subheadline).foregroundStyle(Look.second).lineLimit(1)
                    }
                    Spacer(minLength: 8)
                    Text(Money.inr(yours ? -d.amount : d.amount)).foregroundStyle(d.left == 0 ? AnyShapeStyle(Look.second) : AnyShapeStyle(.primary))
                }
                .contentShape(.rect).accessibilityElement(children: .combine)
            }
            .buttonStyle(.plain)
        }
    }
}

/// Adds a friend, or changes one.
struct PersonForm: View {
    @Environment(Store.self) private var store
    @Environment(Router.self) private var router
    @Environment(\.dismiss) private var dismiss
    var person: Person?
    @State private var name = ""
    @State private var ready = false
    @State private var removing = false
    var body: some View {
        let clean = name.trimmingCharacters(in: .whitespacesAndNewlines), net = person.map { store.standing(with: $0.id) } ?? 0
        let taken = store.data.people.contains { !$0.archived && $0.id != person?.id && $0.name.lowercased() == clean.lowercased() }
        NavigationStack {
            Form {
                Group {
                    Section { TextField("Name", text: $name).textInputAutocapitalization(.words).onChange(of: name) { if name.count > 24 { name = String(name.prefix(24)) } } } footer: {
                        if taken { Text("You already have a friend called \(clean).").foregroundStyle(Look.danger) } else if person == nil { Text("Only a name, and it stays on this iPhone. Nobody gets a message.") }
                    }
                    if person != nil { Section { Button("Remove Friend", role: .destructive) { removing = true } } }
                }
                .listRowBackground(Look.card)
            }
            .kharchlyPage()
            .navigationTitle(person == nil ? "Add a Friend" : "Edit Friend").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel", systemImage: "xmark") { dismiss() }.tint(.primary) }
                ToolbarItem(placement: .confirmationAction) { Button("Save", systemImage: "checkmark") { var p = person ?? Person(id: Store.newId(), name: "", createdAt: Store.stamp(), archived: false); p.name = clean; store.save(p); dismiss() }.disabled(clean.isEmpty || taken) }
            }
            .confirmationDialog("Remove \(person?.name ?? "this friend")?", isPresented: $removing, titleVisibility: .visible) { Button("Remove", role: .destructive) { if let person { dismiss(); router.places.removeAll { $0 == "friend:\(person.id)" }; store.remove(person) } } } message: {
                Text(net == 0 ? "Expenses you shared stay as they are." : "\(net > 0 ? "\(person?.name ?? "") still owes you" : "You still owe \(person?.name ?? "")") \(Money.inr(abs(net))). Kharchly will stop showing it. The expenses stay.")
            }
        }
        .onAppear { if !ready { ready = true; name = person?.name ?? "" } }
        .presentationDetents([.medium, .large])
    }
}

/// Who paid, and who shares the expense. New friends are only saved together with the expense.
struct SplitSheet: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    var amount: Paise
    @Binding var split: Friends.Split
    @Binding var paidBy: String?
    @Binding var added: [Person]
    @State private var friendPaid = false
    @State private var name = ""
    @State private var fixing: Person?
    @FocusState private var typing: Bool

    private var everyone: [Person] { (store.data.people + added).filter { !$0.archived || split.part($0.id) != nil || $0.id == paidBy }.stableSorted { $0.createdAt < $1.createdAt } }
    var body: some View {
        let shares = Friends.shares(amount, split), problem = amount > 0 && !split.people.isEmpty && shares == nil
        let theirs = shares?.reduce(0) { $0 + $1.amount } ?? 0
        NavigationStack {
            List {
                Group {
                    Section {
                        Picker("Who paid?", selection: Binding { friendPaid } set: { on in
                            friendPaid = on
                            if on { paidBy = split.people.count == 1 ? split.people[0].id : nil; split = .init() } else { paidBy = nil }
                        }) { Text("I paid").tag(false); Text("A friend paid").tag(true) }.pickerStyle(.segmented).labelsHidden().listRowInsets(EdgeInsets(top: 8, leading: 8, bottom: 8, trailing: 8))
                    }
                    Section {
                        if !friendPaid && !everyone.isEmpty { line("You", on: split.me, amount: !split.people.isEmpty && shares != nil && amount > 0 ? amount - theirs : nil) { split.me.toggle() } }
                        ForEach(everyone) { p in
                            if friendPaid { line(p.name, on: p.id == paidBy, amount: p.id == paidBy && amount > 0 ? amount : nil) { paidBy = p.id == paidBy ? nil : p.id } } else {
                                let part = split.part(p.id)
                                line(p.name, on: part != nil, amount: part != nil && amount > 0 ? shares?.first { $0.personId == p.id }?.amount ?? part?.fixed : nil, change: { fixing = p }) { if part != nil { split.people.removeAll { $0.id == p.id } } else { split.people.append(.init(id: p.id, fixed: nil)) } }
                            }
                        }
                        HStack(spacing: 12) {
                            SymbolBadge(symbol: "plus", tint: Look.accent)
                            TextField("Add a friend", text: $name).textInputAutocapitalization(.words).autocorrectionDisabled().submitLabel(.done).focused($typing).onSubmit(add).onChange(of: name) { if name.count > 24 { name = String(name.prefix(24)) } }
                            if !name.trimmingCharacters(in: .whitespaces).isEmpty { Button("Add", action: add).buttonStyle(.borderless).fontWeight(.medium) }
                        }
                    } header: { Text(friendPaid ? "Who paid for you?" : "Who shares this?").foregroundStyle(Look.second) } footer: {
                        if problem { Text("Those amounts come to more than \(Money.inr(amount)), or leave someone with nothing.").foregroundStyle(Look.danger) }
                        else if friendPaid { Text("Enter only your own share as the amount. It counts as your spending now, and Kharchly keeps what you owe until you pay it back.") }
                        else { Text("Everyone ticked pays the same. Tap an amount to change it. The full amount counts as spending now, and goes down when a friend pays you back.") }
                    }
                }
                .listRowBackground(Look.card)
            }
            .kharchlyPage().scrollDismissesKeyboard(.interactively)
            .navigationTitle("Split").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done", systemImage: "checkmark") { add(); dismiss() } } }
            .sheet(item: $fixing) { p in
                AmountSheet(title: "\(p.name)'s Share", hint: "Out of \(Money.inr(amount))", start: shares?.first { $0.personId == p.id }?.amount ?? split.part(p.id)?.fixed ?? 0, allowZero: true, most: amount, tooMuch: "More than \(Money.inr(amount))") { $0 > 0 ? "Set \(Money.inr($0))" : "Share Equally" } save: { v in
                    if let i = split.people.firstIndex(where: { $0.id == p.id }) { split.people[i].fixed = v > 0 ? v : nil }
                }
            }
        }
        .onAppear { friendPaid = paidBy != nil }
    }
    private func add() {
        let clean = name.trimmingCharacters(in: .whitespacesAndNewlines)
        name = ""
        guard !clean.isEmpty else { return }
        let known = everyone.first { $0.name.lowercased() == clean.lowercased() }, person = known ?? Person(id: Store.newId(), name: clean, createdAt: Store.stamp(), archived: false)
        if known == nil { added.append(person) }
        if friendPaid { paidBy = person.id } else if split.part(person.id) == nil { split.people.append(.init(id: person.id, fixed: nil)) }
    }
    private func line(_ name: String, on: Bool, amount: Paise?, change: (() -> Void)? = nil, toggle: @escaping () -> Void) -> some View {
        HStack(spacing: 8) {
            Button(action: toggle) { HStack(spacing: 12) { Avatar(name: name); Text(name).lineLimit(1); Spacer(minLength: 0) }.contentShape(.rect) }.buttonStyle(.plain).accessibilityAddTraits(on ? .isSelected : [])
            if on, let amount {
                if let change { Button(action: change) { Text(Money.inr(amount)).modifier(Pill()) }.buttonStyle(.plain).accessibilityLabel("\(name) pays \(Money.inr(amount)). Change") } else { Text(Money.inr(amount)).font(.subheadline).padding(.horizontal, 14) }
            }
            Button(action: toggle) { Image(systemName: on ? "checkmark.circle.fill" : "circle").font(.title2).foregroundStyle(on ? AnyShapeStyle(Look.accent) : AnyShapeStyle(Look.second.opacity(0.6))).frame(width: 34, height: 44).contentShape(.rect) }.buttonStyle(.plain).accessibilityHidden(true)
        }
    }
}
