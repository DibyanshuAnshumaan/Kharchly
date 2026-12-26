import SwiftUI

struct MoneyView: View {
    @Environment(Store.self) private var store
    @Environment(Router.self) private var router
    var body: some View {
        @Bindable var router = router
        let d = store.data, banks = d.activeAccounts.filter { !$0.isCard }, cards = d.activeAccounts.filter(\.isCard)
        let held = (banks.map(\.id) + [Balance.cash]).compactMap { Balance.of($0, d) }, owed = cards.reduce(0) { $0 - (Balance.of($1.id, d) ?? 0) }
        NavigationStack(path: $router.places) {
            List {
                PlainSection {
                    VStack(alignment: .leading, spacing: 6) {
                        if held.isEmpty {
                            Text("See what's in each account").font(.title3.bold())
                            Text("Open an account or Cash and enter what it holds today. Expenses lower it, and money you receive raises it.").font(.subheadline).foregroundStyle(Look.second)
                        } else {
                            Text("You have").font(.subheadline.weight(.medium)).foregroundStyle(Look.second)
                            BigAmount(amount: held.reduce(0, +), danger: held.reduce(0, +) < 0)
                            if owed > 0 { Text("\(Money.inr(owed)) owed on \(cards.count == 1 ? cards[0].name : "credit cards")").font(.subheadline).foregroundStyle(Look.second) }
                        }
                        HStack(spacing: 10) {
                            WideButton(title: "Money In", symbol: "arrow.down") { router.show(.flow(nil, from: nil, to: banks.first?.id ?? Balance.cash)) }
                            WideButton(title: "Move", symbol: "arrow.left.arrow.right") { router.show(.flow(nil, from: banks.first?.id ?? Balance.cash, to: banks.isEmpty ? cards.first?.id : Balance.cash)) }.disabled(d.activeAccounts.isEmpty)
                        }
                        .padding(.top, 10)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                Section {
                    ForEach(banks) { a in place(a.id, a.name, a.kind?.label ?? "Account", "building.columns") }
                    place(Balance.cash, "Cash", "In your wallet", "banknote")
                    Button("Add Account", systemImage: "plus") { router.show(.account(nil, .savings)) }
                } header: { Text("Accounts").foregroundStyle(Look.second) } footer: { if banks.isEmpty { Text("Use any name you like, such as the bank's. Never enter an account number.") } }
                .listRowBackground(Look.card)
                Section {
                    ForEach(cards) { a in NavigationLink(value: a.id) { CardRow(account: a) } }
                    Button("Add Credit Card", systemImage: "plus") { router.show(.account(nil, .credit)) }
                } header: { Text("Credit cards").foregroundStyle(Look.second) } footer: { if cards.isEmpty { Text("Add a card with its limit and due dates to see how much is used, and what to pay by when.") } }
                .listRowBackground(Look.card)
                Section {
                    ForEach(FriendRow.all(store), id: \.person.id) { f in NavigationLink(value: "friend:\(f.person.id)") { FriendRow(person: f.person, net: f.net) } }
                    Button("Add a Friend", systemImage: "plus") { router.show(.person(nil)) }
                } header: { Text("Friends").foregroundStyle(Look.second) } footer: { if !d.people.contains(where: { !$0.archived }) { Text("When you pay for friends, or one pays for you, tap Split while adding the expense. Kharchly keeps one amount per person.") } }
                .listRowBackground(Look.card)
                Section {
                    ForEach(d.goals.stableSorted { $0.createdAt < $1.createdAt }) { g in Button { router.show(.goal(g.id)) } label: { GoalRow(goal: g) }.buttonStyle(.plain) }
                    Button("New Goal", systemImage: "plus") { router.show(.goalForm(nil)) }
                } header: { Text("Goals").foregroundStyle(Look.second) } footer: { if d.goals.isEmpty { Text("Save up for something, and see how far you've come.") } }
                .listRowBackground(Look.card)
            }
            .listSectionSpacing(.compact).kharchlyPage()
            .navigationTitle("Money")
            .navigationDestination(for: String.self) { if $0.hasPrefix("friend:") { FriendView(id: String($0.dropFirst(7))) } else { PlaceView(place: $0) } }
        }
    }
    private func place(_ id: String, _ name: String, _ detail: String, _ symbol: String) -> some View {
        let balance = Balance.of(id, store.data)
        return NavigationLink(value: id) {
            HStack(spacing: 12) {
                SymbolBadge(symbol: symbol, tint: id == Balance.cash ? Look.color("aqua") : Look.color("violet"))
                VStack(alignment: .leading, spacing: 1) { Text(name).lineLimit(1); Text(detail).font(.subheadline).foregroundStyle(Look.second).lineLimit(1) }
                Spacer(minLength: 8)
                Text(balance.map(Money.inr) ?? "Not set").foregroundStyle(balance == nil ? AnyShapeStyle(Look.second) : balance! < 0 ? AnyShapeStyle(Look.danger) : AnyShapeStyle(.primary))
            }
            .accessibilityElement(children: .combine)
        }
    }
}


struct WideButton: View {
    var title: String, symbol: String
    var action: () -> Void
    var body: some View {
        Button(action: action) { Label(title, systemImage: symbol).labelStyle(.titleAndIcon).fontWeight(.medium).frame(maxWidth: .infinity, minHeight: 46).background(.fill.tertiary, in: .capsule).contentShape(.capsule) }.buttonStyle(.plain)
    }
}

private extension String { var capitalizedFirst: String { prefix(1).uppercased() + String(dropFirst()) } }

/// A card in the list: what is owed, when to pay, and how much of the limit is used.
private struct CardRow: View {
    @Environment(Store.self) private var store
    var account: Account
    var body: some View {
        let s = Cards.status(account, store.data, today: store.today)
        HStack(spacing: 12) {
            SymbolBadge(symbol: "creditcard", tint: Look.color("magenta"))
            VStack(alignment: .leading, spacing: 5) {
                HStack(alignment: .firstTextBaseline, spacing: 8) { Text(account.name).lineLimit(1); Spacer(minLength: 0); Text(Money.inr(s.owed)) }
                if let used = s.used, let limit = s.limit { Tube(whole: limit, spent: max(0, s.owed), tint: used >= 0.9 ? Look.danger : Look.accent) }
                HStack(spacing: 8) {
                    Text(s.used.map { "\(Cards.usedText($0)) used" } ?? (s.owed < 0 ? "In credit" : "Owed"))
                    Spacer(minLength: 0)
                    if let b = s.bill { Text(Self.due(b)).foregroundStyle(b.state == .overdue ? Look.danger : b.state == .today ? Look.warn : Look.second) }
                }
                .font(.subheadline).foregroundStyle(Look.second)
            }
        }
        .padding(.vertical, 2).accessibilityElement(children: .combine)
    }
    static func due(_ b: Cards.Bill) -> String { switch b.state { case .paid: "Paid"; case .overdue: "Overdue"; case .today: "Due today"; case .due: "Due \(Dates.short(b.due, today: b.due))" } }
}

// ---------- one account, a card, or cash ----------
struct PlaceView: View {
    @Environment(Store.self) private var store
    @Environment(Router.self) private var router
    var place: String
    @State private var setting = false
    @State private var stopping = false

    var body: some View {
        let account = store.data.accounts.first { $0.id == place }, name = store.name(of: place)
        if place == Balance.cash || account?.archived == false { page(account, name) } else { Look.page.ignoresSafeArea().onAppear { router.places.removeAll { $0 == place } } }
    }
    private func page(_ account: Account?, _ name: String) -> some View {
        let d = store.data, card = account?.isCard == true, balance = Balance.of(place, d), activity = Balance.activity(place, d)
        let bank = d.activeAccounts.first { !$0.isCard && $0.id != place }?.id ?? Balance.cash
        return List {
            PlainSection {
                VStack(alignment: .leading, spacing: 6) {
                    if card, let account { CardFace(account: account) }
                    if let balance {
                        if !card {
                            Text("Balance").font(.subheadline.weight(.medium)).foregroundStyle(Look.second)
                            BigAmount(amount: balance, danger: balance < 0)
                            if balance < 0 { Text("Below zero. If that isn't right, correct the balance.").font(.subheadline).foregroundStyle(Look.second) }
                        }
                        HStack(spacing: 10) {
                            if card {
                                WideButton(title: "Pay Bill", symbol: "arrow.left.arrow.right") { router.show(.flow(nil, from: bank, to: place)) }
                                WideButton(title: "Refund", symbol: "arrow.down") { router.show(.flow(nil, from: nil, to: place)) }
                            } else {
                                WideButton(title: "Money In", symbol: "arrow.down") { router.show(.flow(nil, from: nil, to: place)) }
                                WideButton(title: "Move", symbol: "arrow.left.arrow.right") { router.show(.flow(nil, from: place, to: place == Balance.cash ? bank : Balance.cash)) }.disabled(place == Balance.cash && bank == Balance.cash)
                            }
                        }
                        .padding(.top, 10)
                    } else {
                        Text("How much is in \(place == Balance.cash ? "your wallet" : name)?").font(.title3.bold())
                        Text("Enter what it holds right now. Kharchly keeps count from there.").font(.subheadline).foregroundStyle(Look.second)
                        MainButton(title: "Set Balance") { setting = true }.padding(.top, 8)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            if card, let account { CardDetails(account: account) }
            ForEach(days(activity), id: \.date) { day in
                Section { ForEach(day.items) { row($0, card: card, last: $0.id == activity.last?.id) } } header: { Text(Dates.day(day.date, today: store.today)).foregroundStyle(Look.second) }
            }
            .listRowBackground(Look.card)
            if activity.isEmpty { Section { Text("Expenses paid from \(place == Balance.cash ? "cash" : "this account"), and money that comes in, show up here.").font(.subheadline).foregroundStyle(Look.second) }.listRowBackground(Look.card) }
        }
        .listSectionSpacing(.compact).kharchlyPage()
        .navigationTitle(name).navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Menu("More", systemImage: "ellipsis") {
                    if balance != nil { Button(card ? "Correct Amount Owed" : "Correct Balance", systemImage: "equal.circle") { setting = true } }
                    if let account { Button(card ? "Edit Card" : "Edit Account", systemImage: "pencil") { router.show(.account(account, account.kind ?? .savings)) } }
                    if balance != nil && !card { Button("Stop Keeping Count", systemImage: "minus.circle", role: .destructive) { stopping = true } }
                }
                .tint(.primary)
            }
        }
        .sheet(isPresented: $setting) {
            AmountSheet(title: card ? "Amount Owed" : balance == nil ? "Set Balance" : "Correct Balance", hint: card ? "What you owe on \(name) right now." : place == Balance.cash ? "The cash you have right now." : "What \(name) holds right now.",
                        start: max(0, (card ? -1 : 1) * (balance ?? 0)), allowZero: true) { "Set to \(Money.inr($0))" } save: { store.setBalance(place, card ? -$0 : $0) }
        }
        .confirmationDialog("Stop keeping count?", isPresented: $stopping, titleVisibility: .visible) { Button("Stop", role: .destructive) { store.setBalance(place, nil) } } message: { Text("\(name) won't show a balance. Its expenses and money in stay.") }
    }
    /// The moment a balance was entered keeps its place, even between two expenses of one day.
    private func days(_ list: [Balance.Activity]) -> [(date: ISODate, items: [Balance.Activity])] {
        var out: [(date: ISODate, items: [Balance.Activity])] = []
        for a in list { if out.last?.date == a.date { out[out.count - 1].items.append(a) } else { out.append((a.date, [a])) } }
        return out
    }
    @ViewBuilder private func row(_ a: Balance.Activity, card: Bool, last: Bool) -> some View {
        switch a.what {
        case .expense(let e):
            Button { router.show(.expense(e)) } label: { EntryRow(entry: e) }.buttonStyle(.plain).swipeActions { Button("Delete", systemImage: "trash", role: .destructive) { store.delete(e) } }
        case .flow(let f, _):
            Button { router.show(.flow(f, from: f.from, to: f.to, friend: f.personId)) } label: { FlowRow(flow: f, place: place) }.buttonStyle(.plain).swipeActions { Button("Delete", systemImage: "trash", role: .destructive) { store.delete(f) } }
        case .set(let o):
            HStack(spacing: 12) {
                SymbolBadge(symbol: "equal")
                VStack(alignment: .leading, spacing: 1) { Text(card ? "Amount owed entered" : "Balance entered"); if !last { Text("Anything earlier is already included").font(.subheadline).foregroundStyle(Look.second) } }
                Spacer(minLength: 8)
                Text(Money.inr(card ? -o.amount : o.amount))
            }
            .accessibilityElement(children: .combine)
        }
    }
}

struct FlowRow: View {
    @Environment(Store.self) private var store
    var flow: Flow, place: String
    var body: some View {
        let into = flow.to == place, friend = store.data.people.first { $0.id == flow.personId }?.name
        let what = flow.to == nil ? "Paid back \(friend ?? "a friend")" : flow.personId != nil ? "\(friend ?? "A friend") paid back" : flow.from == nil ? "Money in" : into ? "From \(store.name(of: flow.from))" : "To \(store.name(of: flow.to))"
        let detail = [flow.note.isEmpty ? nil : what, flow.time.map { Dates.moment(flow.date, $0).formatted(date: .omitted, time: .shortened) }].compactMap { $0 }.joined(separator: " · ")
        HStack(spacing: 12) {
            SymbolBadge(symbol: flow.to == nil ? "arrow.up" : flow.from == nil ? "arrow.down" : "arrow.left.arrow.right", tint: into ? Look.good : Look.second)
            VStack(alignment: .leading, spacing: 1) { Text(flow.note.isEmpty ? what : flow.note).lineLimit(1); if !detail.isEmpty { Text(detail).font(.subheadline).foregroundStyle(Look.second).lineLimit(1) } }
            Spacer(minLength: 8)
            Text("\(into ? "+" : "")\(Money.inr(into ? flow.amount : -flow.amount))").foregroundStyle(into ? AnyShapeStyle(Look.good) : AnyShapeStyle(.primary))
        }
        .contentShape(.rect).accessibilityElement(children: .combine)
    }
}

/// The card itself: its name, what is owed, how much of the limit that is, and when to pay.
private struct CardFace: View {
    @Environment(Store.self) private var store
    var account: Account
    private static let faces: [UInt32] = [0x4F44C4, 0x0D6866, 0x84306A]
    var body: some View {
        let s = Cards.status(account, store.data, today: store.today), at = store.data.activeAccounts.filter(\.isCard).firstIndex { $0.id == account.id } ?? 0
        let one = Color(light: Self.faces[at % 3], dark: Self.faces[at % 3])
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline) { Text(account.name).fontWeight(.medium).lineLimit(1); Spacer(minLength: 8); if let b = s.bill { Text(CardRow.due(b)).font(.subheadline).foregroundStyle(.white.opacity(0.8)) } }
            Spacer(minLength: 24)
            Text(s.owed < 0 ? "In credit" : "You owe").font(.footnote).foregroundStyle(.white.opacity(0.8))
            Text(Money.inr(abs(s.owed))).font(.largeTitle.weight(.semibold)).tracking(-1).lineLimit(1).minimumScaleFactor(0.5)
            if let used = s.used, let limit = s.limit {
                GeometryReader { g in Capsule().fill(.white.opacity(0.2)).overlay(alignment: .leading) { if used > 0 { Capsule().fill(used >= 0.9 ? Color(light: 0xFFB4A8, dark: 0xFFB4A8) : .white).frame(width: max(5, g.size.width * min(1, used))) } } }.frame(height: 4).padding(.top, 10)
                Text("\(Cards.usedText(used)) of \(Money.inr(limit)) used").font(.footnote).foregroundStyle(.white.opacity(0.8)).padding(.top, 8)
            }
        }
        .foregroundStyle(.white).padding(20).frame(maxWidth: .infinity, minHeight: 176, alignment: .leading)
        .background { Color(light: 0x16152C, dark: 0x16152C).overlay(RadialGradient(colors: [one, one.opacity(0)], center: .topTrailing, startRadius: 0, endRadius: 380)) }
        .clipShape(.rect(cornerRadius: 26)).accessibilityElement(children: .combine)
    }
}

private struct CardDetails: View {
    @Environment(Store.self) private var store
    @Environment(Router.self) private var router
    var account: Account
    var body: some View {
        let s = Cards.status(account, store.data, today: store.today), today = store.today
        let loose = store.data.entries.filter { $0.mode == .credit && $0.accountId == nil && $0.paidBy == nil }
        if !loose.isEmpty {
            // With no card chosen they can't raise what is owed on one.
            Section { Button { store.put(loose, on: account) } label: { LabeledContent("Add \(loose.count) \(loose.count == 1 ? "expense" : "expenses") to \(account.name)", value: Money.inr(loose.total)) } } footer: { Text("\(loose.count == 1 ? "This was" : "These were") paid by credit card, but no card was chosen.") }.listRowBackground(Look.card)
        }
        if s.limit == nil && s.statement == nil && s.bill == nil {
            Section { Button("Add Limit and Due Dates", systemImage: "plus") { router.show(.account(account, .credit)) } } footer: { Text("Kharchly then shows how much of the limit is used, and what to pay by when.") }.listRowBackground(Look.card)
        } else {
            Section {
                if let b = s.bill {
                    LabeledContent {
                        if b.state == .paid { Text("Paid").foregroundStyle(Look.good) } else if let left = b.left { Text(Money.inr(left)).fontWeight(.semibold).foregroundStyle(.primary) }
                    } label: {
                        Text(b.state == .paid ? "Bill" : b.left == nil ? "Next bill" : "To pay")
                        Text(b.state == .paid ? ((b.billed ?? 0) > 0 ? "\(Money.inr(b.billed!)) was due \(Dates.short(b.due, today: today))" : "Nothing to pay") : "\(b.state == .overdue ? "Was due" : "Due") \(Dates.short(b.due, today: today)), \(Self.days(today, b.due))")
                            .foregroundStyle(b.state == .overdue ? Look.danger : b.state == .today ? Look.warn : Look.second)
                    }
                }
                if let next = s.statement { LabeledContent { Text(Dates.short(next, today: today)) } label: { Text("Next statement"); Text(Self.days(today, next).capitalizedFirst) } }
                if let free = s.free { LabeledContent("Still free") { Text(Money.inr(free)).foregroundStyle(free < 0 ? Look.danger : Look.second) } }
            } footer: { if let b = s.bill, b.left == nil, b.state != .paid { Text("Kharchly works out the amount from the first statement after you set what you owe on \(account.name).") } }
            .listRowBackground(Look.card)
        }
    }
    static func days(_ today: ISODate, _ d: ISODate) -> String { let n = Dates.gap(today, d); return n == 0 ? "today" : n == 1 ? "tomorrow" : n > 1 ? "in \(n) days" : "\(-n) \(n == -1 ? "day" : "days") ago" }
}

// ---------- adding and changing an account ----------
struct AccountForm: View {
    @Environment(Store.self) private var store
    @Environment(Router.self) private var router
    @Environment(\.dismiss) private var dismiss
    var account: Account?
    var kind: AccountKind
    @State private var ready = false
    @State private var name = ""
    @State private var type = AccountKind.savings
    @State private var balance: Paise?
    @State private var info = CardInfo()
    @State private var asking = false
    @State private var limiting = false
    @State private var removing = false

    var body: some View {
        let card = type == .credit, clean = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let taken = store.data.activeAccounts.contains { $0.id != account?.id && $0.name.lowercased() == clean.lowercased() }
        NavigationStack {
            Form {
                Group {
                    Section {
                        TextField("Name", text: $name, prompt: Text(card ? "Name, such as Rewards Card" : "Name, such as Savings")).accessibilityLabel("Name").onChange(of: name) { if name.count > 24 { name = String(name.prefix(24)) } }
                        Picker("Type", selection: $type) { ForEach(AccountKind.allCases) { Text($0.label).tag($0) } }.onChange(of: type) { balance = nil }
                    } footer: { if taken { Text("You already have an account called \(clean).").foregroundStyle(Look.danger) } else { Text("Just a name, such as the bank. Never an account or card number.") } }
                    // A new account, or one whose balance now means something else.
                    if account == nil || account!.isCard != card {
                        Section { Button { asking = true } label: { LabeledContent(card ? "Owed now" : "Balance now", value: balance.map(Money.inr) ?? (card ? Money.inr(0) : "Not set")) }.foregroundStyle(.primary) } footer: { Text(card ? "Optional. What you still have to pay on the card. Using it raises this, and paying its bill lowers it." : "Optional. Kharchly keeps count from there: expenses lower it, and money in raises it.") }
                    }
                    if card {
                        Section {
                            Button { limiting = true } label: { LabeledContent("Credit limit", value: info.limit.map(Money.inr) ?? "Not set") }.foregroundStyle(.primary)
                            dayPicker("Statement comes on", $info.statementDay)
                            dayPicker("Payment due on", $info.dueDay)
                        } header: { Text("Limit and due dates") } footer: { Text("All optional. You'll find them on the card's last statement.") }
                    }
                    if account != nil { Section { Button(card ? "Remove Card" : "Remove Account", role: .destructive) { removing = true } } }
                }
                .listRowBackground(Look.card)
            }
            .kharchlyPage().scrollDismissesKeyboard(.interactively)
            .navigationTitle(account == nil ? (card ? "Add Credit Card" : "Add Account") : card ? "Edit Card" : "Edit Account").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel", systemImage: "xmark") { dismiss() }.tint(.primary) }
                ToolbarItem(placement: .confirmationAction) { Button("Save", systemImage: "checkmark") { save(clean) }.disabled(clean.isEmpty || taken) }
            }
            .sheet(isPresented: $asking) { AmountSheet(title: card ? "Owed Now" : "Balance Now", hint: card ? "What you owe on the card right now." : "What the account holds right now.", start: balance ?? 0, allowZero: true) { "Set to \(Money.inr($0))" } save: { balance = $0 } }
            .sheet(isPresented: $limiting) { AmountSheet(title: "Credit Limit", hint: "The most you can owe on the card.", start: info.limit ?? 0, allowZero: info.limit != nil) { $0 > 0 ? "Set \(Money.inr($0))" : info.limit != nil ? "Remove Limit" : "Enter an amount" } save: { info.limit = $0 > 0 ? $0 : nil } }
            .confirmationDialog("Remove \(account?.name ?? "this account")?", isPresented: $removing, titleVisibility: .visible) { Button("Remove", role: .destructive) { if let account { dismiss(); router.places.removeAll { $0 == account.id }; store.remove(account) } } } message: { Text("Expenses already linked to it keep the name.") }
        }
        .onAppear { if !ready { ready = true; name = account?.name ?? ""; type = account?.kind ?? kind; info = account?.card ?? CardInfo() } }
    }
    private func dayPicker(_ title: String, _ day: Binding<Int?>) -> some View {
        Picker(title, selection: day) { Text("Not set").tag(Int?.none); ForEach(1...31, id: \.self) { Text($0 == 31 ? "Last day" : Dates.ordinal($0)).tag(Int?.some($0)) } }
    }
    private func save(_ name: String) {
        var a = account ?? Account(id: Store.newId(), name: "", kind: type, order: 0, archived: false)
        a.name = name; a.kind = type
        a.card = type == .credit && info != CardInfo() ? info : nil
        store.save(a, replacing: account, balance: balance.map { type == .credit ? -$0 : $0 }) // money owed is kept as a negative balance
        dismiss()
    }
}

// ---------- money in, and moving money ----------
struct FlowView: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    /// Money comes in when `from` is empty, and moves between two places otherwise.
    var flow: Flow?, from: String?, to: String?
    /// Set when a friend pays back, or is paid back. Then `to` is empty.
    var friend: String?
    @State private var ready = false
    @State private var raw = ""
    @State private var fresh = false
    @State private var note = ""
    @State private var source = Balance.cash
    @State private var target = Balance.cash
    @State private var picked: Date?
    @State private var opened = Date()
    @FocusState private var typing: Bool

    private var repaying: Bool { friend != nil && to == nil }
    private var moving: Bool { from != nil && !repaying }
    private func isCard(_ id: String?) -> Bool { store.data.accounts.first { $0.id == id }?.isCard == true }

    var body: some View {
        let amount = Money.paise(raw), toCard = isCard(to), who = store.data.people.first { $0.id == friend }?.name ?? "Your friend", most = limit, when = picked ?? flow.map { Dates.moment($0.date, $0.time) } ?? opened
        NavigationStack {
            VStack(spacing: 10) {
                Spacer(minLength: 0)
                AmountText(raw: raw, fresh: fresh)
                Spacer(minLength: 0)
                TextField("Note", text: $note, prompt: Text(moving || toCard || friend != nil ? "Add a note" : "Salary, pocket money…").foregroundStyle(Look.second)).accessibilityLabel("Note").multilineTextAlignment(.center).focused($typing).submitLabel(.done).frame(minHeight: 44).contentShape(.rect).onTapGesture { typing = true }
                    .onChange(of: note) { if note.count > 80 { note = String(note.prefix(80)) } }
                VStack(spacing: 0) {
                    // Picking the same place on both sides swaps them.
                    if moving || repaying { place("From", Binding { source } set: { if moving && $0 == target { target = source }; source = $0 }, cards: true) }
                    if moving { Divider().padding(.leading, 16) }
                    if !repaying { place(moving ? "To" : "Into", Binding { target } set: { if moving && $0 == source { source = target }; target = $0 }, cards: moving || toCard) }
                }
                .background(Look.card, in: .rect(cornerRadius: 22))
                WhenPill(when: when, hasTime: flow == nil || flow?.time != nil || picked != nil, picked: $picked)
                if !typing { Keypad(raw: $raw, fresh: $fresh, height: 60) }
                MainButton(title: amount == 0 ? "Enter an amount" : amount > most ? (repaying ? "You owe \(Money.inr(most))" : "\(who) owes \(Money.inr(most))") : "\(flow != nil || friend != nil ? "Save" : moving ? (toCard ? "Pay" : "Move") : "Add") \(Money.inr(amount))") { save(amount) }.disabled(amount == 0 || amount > most || (moving && source == target))
            }
            .padding(.horizontal, 20).padding(.bottom, 10).background(Look.page)
            .navigationTitle(friend != nil ? (repaying ? "Pay Back" : "Got Money Back") : moving ? (toCard ? "Pay Card Bill" : "Move Money") : (toCard ? "Refund" : "Money In")).navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel", systemImage: "xmark") { dismiss() }.tint(.primary) }
                if let flow { ToolbarItem(placement: .destructiveAction) { Button("Delete", systemImage: "trash", role: .destructive) { dismiss(); store.delete(flow) } } }
            }
        }
        .onAppear(perform: fill)
    }
    private func place(_ label: String, _ value: Binding<String>, cards: Bool) -> some View {
        let list = store.data.accounts.filter { a in (!a.archived && (cards || !a.isCard)) || a.id == value.wrappedValue }.stableSorted { $0.order < $1.order }
        return Menu {
            Picker(label, selection: value) { ForEach(list) { Text($0.name).tag($0.id) }; Text("Cash").tag(Balance.cash) }.pickerStyle(.inline).labelsHidden()
        } label: {
            // The whole line opens the menu.
            HStack(spacing: 6) { Text(label); Spacer(minLength: 8); Text(store.name(of: value.wrappedValue)).foregroundStyle(Look.second).lineLimit(1); Image(systemName: "chevron.up.chevron.down").font(.footnote).foregroundStyle(Look.second) }
                .padding(.horizontal, 16).frame(minHeight: 48).contentShape(.rect)
        }
        .menuOrder(.fixed).buttonStyle(.plain).accessibilityLabel("\(label), \(store.name(of: value.wrappedValue))")
    }
    /// Never more than what is owed, though an amount saved earlier can always stay as it is.
    private var limit: Paise {
        guard let friend else { return .max }
        return max((repaying ? -1 : 1) * store.standing(with: friend) + (flow?.amount ?? 0), flow?.amount ?? 0)
    }
    private func fill() {
        guard !ready else { return }
        ready = true
        source = from ?? Balance.cash; target = to ?? Balance.cash
        if let flow { raw = Money.raw(flow.amount); fresh = true; note = flow.note; return }
        if friend != nil { raw = Money.raw(max(0, limit)); fresh = true; return }
        // Paying a card starts with what is due, or with everything owed.
        if moving, let card = store.data.accounts.first(where: { $0.id == to && $0.isCard }) {
            let s = Cards.status(card, store.data, today: store.today), due = s.bill?.left ?? 0
            raw = Money.raw(due > 0 ? due : max(0, s.owed)); fresh = !raw.isEmpty
        }
    }
    private func save(_ amount: Paise) {
        guard amount > 0, amount <= limit, !moving || source != target else { return }
        let time = Date()
        store.save(Flow(id: flow?.id ?? Store.newId(), amount: amount, from: moving || repaying ? source : nil, to: repaying ? nil : target, note: note.trimmingCharacters(in: .whitespacesAndNewlines), date: picked.map { Dates.today($0) } ?? flow?.date ?? store.today,
                        time: picked.map { Dates.clock($0) } ?? (flow != nil ? flow?.time : Dates.clock(time)), createdAt: flow?.createdAt ?? Store.stamp(), personId: friend), replacing: flow)
        dismiss()
    }
}
