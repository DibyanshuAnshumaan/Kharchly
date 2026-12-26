import SwiftUI

/// One bill on one date: a recurring expense, or a credit card's bill.
struct BillItem: Identifiable {
    enum Part: String, CaseIterable, Identifiable {
        case overdue, upcoming, paid
        var id: String { rawValue }
        var title: String { switch self { case .overdue: "Overdue"; case .upcoming: "Upcoming"; case .paid: "Paid" } }
        var tint: Color { switch self { case .overdue: Look.danger; case .upcoming: Look.accent; case .paid: Look.good } }
    }
    var id: String, name: String, symbol: String, color: Color, date: ISODate, amount: Paise?, part: Part, today: Bool, detail: String
    var rule: Recurring?, entry: Entry?, account: Account?

    @MainActor static func all(_ month: MonthKey, _ store: Store) -> [BillItem] {
        let today = store.today
        let bills = Bills.inMonth(month, entries: store.data.entries, rules: store.data.recurring, today: today).map { b in
            let c = store.data.category(b.categoryId)
            return BillItem(id: b.id, name: b.name, symbol: Look.symbol(c.icon), color: Look.color(c.color), date: b.date, amount: b.amount, part: b.state == .paid ? .paid : b.state == .overdue ? .overdue : .upcoming, today: b.state == .today,
                            detail: b.entry.map { "Paid \(Dates.near($0.date, today))" } ?? when(b.date, today), rule: b.rule, entry: b.entry)
        }
        let cards = Cards.inMonth(month, store.data, today: today).map { c in
            BillItem(id: "card:\(c.id)", name: "\(c.account.name) bill", symbol: "creditcard", color: Look.second, date: c.date, amount: c.state == .paid ? c.billed : c.left, part: c.state == .paid ? .paid : c.state == .overdue ? .overdue : .upcoming, today: c.state == .today,
                     detail: c.state == .paid ? "Paid" : when(c.date, today), account: c.account)
        }
        return (bills + cards).stableSorted { $0.date < $1.date }
    }
    /// "Mon 28 Dec, in 3 days", or how late it is.
    static func when(_ date: ISODate, _ today: ISODate) -> String {
        let n = Dates.gap(today, date)
        if n == 0 { return "Due today" }
        if n < 0 { return "\(-n) \(n == -1 ? "day" : "days") late" }
        return Dates.day(date, today: today) + (n == 1 ? ", tomorrow" : n <= 31 ? ", in \(n) days" : "")
    }
}

struct BillsView: View {
    @Environment(Store.self) private var store
    @Environment(Router.self) private var router
    @State private var picked: MonthKey?
    @State private var day: ISODate?
    @State private var listing = false

    var body: some View {
        let now = Dates.month(store.today), month = picked ?? now, items = BillItem.all(month, store)
        let some = !store.data.recurring.isEmpty || store.data.entries.contains { $0.recurringId != nil } || store.data.accounts.contains { !$0.archived && $0.card?.dueDay != nil }
        NavigationStack {
            Group {
                if some { list(month, items) } else {
                    ContentUnavailableView { Label("Never miss a bill", systemImage: "calendar") } description: { Text("Add rent, recharges and subscriptions once. Kharchly shows when each one is due, and can remind you.") } actions: { Button("Add Bill") { router.show(.billForm(nil)) }.buttonStyle(.borderedProminent) }
                        .background(Look.page)
                }
            }
            .navigationTitle("Bills")
            .navigationDestination(isPresented: $listing) { RuleList() }
            .toolbar {
                if some {
                    ToolbarItemGroup(placement: .topBarTrailing) {
                        Button("Show \(Dates.monthLabel(Dates.shift(month, -1)))", systemImage: "chevron.left") { go(Dates.shift(month, -1)) }.tint(.primary)
                        Button("Show \(Dates.monthLabel(Dates.shift(month, 1)))", systemImage: "chevron.right") { go(Dates.shift(month, 1)) }.tint(.primary)
                    }
                    ToolbarSpacer(.fixed, placement: .topBarTrailing)
                    ToolbarItem(placement: .topBarTrailing) { Button("Add") { router.show(.billForm(nil)) }.tint(.primary).accessibilityLabel("Add bill") }
                }
            }
        }
    }
    private func go(_ month: MonthKey) { picked = month == Dates.month(store.today) ? nil : month; day = nil }

    private func list(_ month: MonthKey, _ items: [BillItem]) -> some View {
        List {
            PlainSection { MonthGrid(month: month, today: store.today, items: items, day: $day) }
            let choice = store.data.settings.reminders, offering = !choice.on && !choice.asked
            if let day {
                Section { ForEach(items.filter { $0.date == day }) { row($0) } } header: { HStack { Text(Dates.day(day, today: store.today)).foregroundStyle(Look.second); Spacer(); TextButton(title: "Show All") { self.day = nil }.font(.subheadline) } }
            } else {
                ForEach(BillItem.Part.allCases) { part in
                    let these = items.filter { $0.part == part }
                    if !these.isEmpty { Section { ForEach(these) { row($0) } } header: { HStack { Text(part.title); Spacer(); Text(Money.inr(these.reduce(0) { $0 + ($1.amount ?? 0) })) }.foregroundStyle(Look.second) } }
                    if part == .overdue && offering { ReminderOffer() } // what is late comes first
                }
                if items.isEmpty { Section { Text("No bills in \(Dates.monthName(month)).").foregroundStyle(Look.second).listRowBackground(Look.card) } }
            }
            if !store.data.recurring.isEmpty { Section { Button("All Recurring Expenses") { listing = true }.listRowBackground(Look.card) } }
        }
        .listSectionSpacing(.compact).kharchlyPage()
    }

    private func row(_ i: BillItem) -> some View {
        HStack(alignment: .center, spacing: 8) {
            Button { open(i) } label: {
                HStack(spacing: 12) {
                    SymbolBadge(symbol: i.symbol, tint: i.color)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(i.name).lineLimit(1)
                        Text(i.detail).font(.subheadline).foregroundStyle(i.part == .overdue ? Look.danger : i.today ? Look.warn : Look.second)
                    }
                    Spacer(minLength: 0)
                }
                .contentShape(.rect)
            }
            .buttonStyle(.plain).accessibilityLabel([i.name, i.detail, i.amount.map(Money.inr)].compactMap { $0 }.joined(separator: ", "))
            VStack(alignment: .trailing, spacing: 1) {
                if let amount = i.amount { Text(Money.inr(amount)).accessibilityHidden(true) }
                if i.entry == nil, let rule = i.rule {
                    // The words are small, and the space round them takes the tap too.
                    Button { pay(rule, i.date) } label: { Text("Mark Paid").font(.subheadline.weight(.medium)).foregroundStyle(Look.accent).padding(.vertical, 13).padding(.leading, 16).contentShape(.rect) }
                        .buttonStyle(.plain).accessibilityLabel("Mark \(i.name) paid").padding(.vertical, -13).padding(.leading, -16)
                }
            }
        }
        .listRowBackground(Look.card)
    }
    private func open(_ i: BillItem) {
        if let entry = i.entry { router.show(.expense(entry)) } else if let rule = i.rule { router.show(.bill(rule.id)) } else if let account = i.account { router.places = [account.id]; router.tab = .money }
    }
    /// Only the earliest open date can be settled with one tap. A later one goes through the form.
    private func pay(_ rule: Recurring, _ date: ISODate) { if Bills.nextOpen(rule) == date { store.markPaid(rule) } else { router.show(.pay(rule)) } }
}

/// A plain month. Only days with a bill carry anything: its icon, or a tick once it's paid.
private struct MonthGrid: View {
    var month: MonthKey, today: ISODate, items: [BillItem]
    @Binding var day: ISODate?
    var body: some View {
        let before = Dates.weekday("\(month)-01"), length = Dates.length(month)
        VStack(spacing: 6) {
            HStack(alignment: .firstTextBaseline) {
                Text(Dates.monthLabel(month)).font(.headline)
                Spacer()
                if !items.isEmpty { Text("\(items.filter { $0.part == .paid }.count) of \(items.count) paid").font(.subheadline).foregroundStyle(Look.second) }
            }
            .padding(.horizontal, 4).padding(.bottom, 4)
            HStack(spacing: 0) { ForEach(0..<7, id: \.self) { i in Text(["S", "M", "T", "W", "T", "F", "S"][i]).font(.caption).foregroundStyle(Look.second).frame(maxWidth: .infinity) } }.accessibilityHidden(true)
            ForEach(0..<((before + length + 6) / 7), id: \.self) { week in
                HStack(spacing: 0) { ForEach(0..<7, id: \.self) { i in cell(week * 7 + i - before + 1, length).frame(maxWidth: .infinity, minHeight: 48, alignment: .top) } }
            }
        }
    }
    @ViewBuilder private func cell(_ n: Int, _ length: Int) -> some View {
        if n >= 1 && n <= length {
            let date = Dates.dayIn(month, n), here = items.filter { $0.date == date }
            if let first = here.first(where: { $0.part == .overdue }) ?? here.first(where: { $0.part == .upcoming }) ?? here.first {
                Button { day = day == date ? nil : date } label: {
                    VStack(spacing: 2) {
                        number(n, date, strong: true)
                        Image(systemName: first.part == .paid ? "checkmark" : first.symbol).font(.footnote).foregroundStyle(first.part.tint).frame(height: 16)
                    }
                    .frame(maxWidth: .infinity, minHeight: 48, alignment: .top).background(.fill.secondary.opacity(day == date ? 1 : 0), in: .rect(cornerRadius: 14)).contentShape(.rect)
                }
                .buttonStyle(.plain).accessibilityLabel("\(Dates.day(date, today: today)): \(here.map { "\($0.name), \($0.part.rawValue)" }.joined(separator: "; "))").accessibilityAddTraits(day == date ? .isSelected : [])
            } else { number(n, date, strong: false).accessibilityHidden(true) }
        } else { Color.clear }
    }
    private func number(_ n: Int, _ date: ISODate, strong: Bool) -> some View {
        Text("\(n)").font(.subheadline).fontWeight(date == today ? .semibold : .regular).foregroundStyle(date == today ? AnyShapeStyle(Look.page) : strong ? AnyShapeStyle(.primary) : AnyShapeStyle(Look.second))
            .frame(minWidth: 27, minHeight: 27).background { if date == today { Circle().fill(.primary) } }
    }
}

/// Every recurring expense, paused ones last.
private struct RuleList: View {
    @Environment(Store.self) private var store
    @Environment(Router.self) private var router
    var body: some View {
        let rules = store.data.recurring.map { (rule: $0, status: Bills.status($0, store.data.entries, today: store.today)) }
            .stableSorted { a, b in a.rule.paused != b.rule.paused ? b.rule.paused : a.status.due < b.status.due }
        List {
            Section {
                ForEach(rules, id: \.rule.id) { r, s in
                    let c = store.data.category(r.categoryId)
                    Button { router.show(r.paused ? .billForm(r) : .bill(r.id)) } label: {
                        HStack(spacing: 12) {
                            IconBadge(icon: c.icon, color: c.color)
                            VStack(alignment: .leading, spacing: 1) {
                                Text(r.name).lineLimit(1)
                                Text(r.paused ? Bills.label(r.rhythm) : "\(Bills.label(r.rhythm)), \(s.state == .overdue ? "since" : "next") \(Dates.near(s.due, store.today))").font(.subheadline).foregroundStyle(Look.second)
                            }
                            Spacer(minLength: 8)
                            VStack(alignment: .trailing, spacing: 1) { Text(Money.inr(r.amount)); StateText(state: s.state).font(.subheadline) }
                        }
                        .contentShape(.rect).accessibilityElement(children: .combine)
                    }
                    .buttonStyle(.plain)
                }
                .listRowBackground(Look.card)
            } footer: { Text("If the app was closed on a due date, a bill that is added for you shows up the next time you open Kharchly.") }
        }
        .kharchlyPage().navigationTitle("Recurring").navigationBarTitleDisplayMode(.inline)
        .toolbar { ToolbarItem(placement: .topBarTrailing) { Button("Add") { router.show(.billForm(nil)) }.tint(.primary).accessibilityLabel("Add bill") } }
    }
}

struct StateText: View {
    var state: Bills.State
    var body: some View {
        switch state {
        case .paid: Text("Paid").foregroundStyle(Look.good)
        case .overdue: Text("Overdue").foregroundStyle(Look.danger)
        case .today: Text("Due today").foregroundStyle(Look.warn)
        case .due: Text("Due").foregroundStyle(Look.second)
        case .paused: Text("Paused").foregroundStyle(Look.second)
        }
    }
}

/// One bill: how it stands, and what can be done about it.
struct BillSheet: View {
    @Environment(Store.self) private var store
    @Environment(Router.self) private var router
    @Environment(\.dismiss) private var dismiss
    var id: String
    var body: some View {
        if let rule = store.data.recurring.first(where: { $0.id == id }) {
            let c = store.data.category(rule.categoryId), s = Bills.status(rule, store.data.entries, today: store.today), due = Dates.near(s.due, store.today)
            NavigationStack {
                List {
                    Section {
                        HStack(spacing: 12) {
                            IconBadge(icon: c.icon, color: c.color)
                            VStack(alignment: .leading, spacing: 1) { Text(Money.inr(rule.amount)).font(.headline); Text(Bills.label(rule.rhythm)).font(.subheadline).foregroundStyle(Look.second) }
                            Spacer(minLength: 8)
                            VStack(alignment: .trailing, spacing: 1) {
                                StateText(state: s.state)
                                if s.state != .today { Text(s.state == .paid ? "on \(Dates.near(s.paidOn ?? s.due, store.today))" : s.state == .overdue ? "since \(due)" : due).font(.subheadline).foregroundStyle(Look.second) }
                            }
                        }
                        if s.state == .paid { LabeledContent("Next due", value: due) }
                    } footer: {
                        Text((rule.auto ? "Added by itself on \(due), unless you log the payment first." : "Stays due until you log the payment or skip it.") + (Bills.countsFromPayment(rule) ? " The next one counts from the day you pay." : ""))
                    }
                    .listRowBackground(Look.card)
                }
                .kharchlyPage()
                .safeAreaInset(edge: .bottom) {
                    VStack(spacing: 2) {
                        MainButton(title: "Log Payment") { router.show(.pay(rule)) }
                        TextButton(title: "Skip to \(Dates.near(Bills.nextOpen(Bills.skip(rule)), store.today))") { dismiss(); store.skip(rule) }.fontWeight(.medium)
                    }
                    .padding(.horizontal, 20).padding(.bottom, 6)
                }
                .navigationTitle(rule.name).navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark") { dismiss() }.tint(.primary) }
                    ToolbarItem(placement: .primaryAction) { Button("Edit") { router.show(.billForm(rule)) }.tint(.primary) }
                }
            }
            .presentationDetents([.medium, .large])
        }
    }
}

/// Adds a recurring expense, or changes one.
struct BillForm: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    var rule: Recurring?
    @State private var ready = false
    @State private var name = ""
    @State private var raw = ""
    @State private var category = ""
    @State private var mode = Mode.upi
    @State private var account: String?
    @State private var start = Date()
    @State private var preset = "month"
    @State private var every = 30
    @State private var auto = true
    @State private var paused = false
    @State private var deleting = false

    private static let presets: [(id: String, label: String, rhythm: Repeat)] = [
        ("month", "Monthly", Repeat(unit: .month, every: 1)), ("week", "Weekly", Repeat(unit: .week, every: 1)), ("year", "Yearly", Repeat(unit: .year, every: 1)),
        ("d28", "Every 28 days", Repeat(unit: .days, every: 28)), ("d84", "Every 84 days", Repeat(unit: .days, every: 84)),
    ]
    private var rhythm: Repeat { Self.presets.first { $0.id == preset }?.rhythm ?? (preset == "kept" ? rule!.rhythm : Repeat(unit: .days, every: every)) }
    private var valid: Bool { !name.trimmingCharacters(in: .whitespaces).isEmpty && Money.paise(raw) > 0 && !category.isEmpty && (1...3650).contains(rhythm.every) }
    /// The bill as it will be saved.
    private var made: Recurring {
        var r = rule ?? Recurring(id: Store.newId(), name: "", amount: 0, categoryId: "", mode: .upi, start: "", rhythm: rhythm, paused: false, createdAt: Store.stamp(), auto: true)
        r.name = name.trimmingCharacters(in: .whitespacesAndNewlines); r.amount = Money.paise(raw); r.categoryId = category; r.mode = mode; r.accountId = mode == .cash ? nil : account
        r.start = Dates.today(start); r.rhythm = rhythm; r.auto = auto; r.paused = paused
        if rule?.paused == true && !paused { return Bills.resume(r, today: store.today) }
        return rule == nil ? Bills.settleOld(r, today: store.today) : r
    }

    var body: some View {
        NavigationStack {
            Form {
                Group {
                    Section {
                        TextField("Name", text: $name, prompt: Text("Name, such as Rent")).accessibilityLabel("Name").onChange(of: name) { if name.count > 60 { name = String(name.prefix(60)) } }
                        HStack { Text("Amount"); TextField("Amount", text: $raw, prompt: Text("₹0")).accessibilityLabel("Amount").keyboardType(.decimalPad).multilineTextAlignment(.trailing).onChange(of: raw) { raw = Money.clean(raw) } }
                    }
                    Section {
                        DatePicker(rule == nil ? "First due date" : "Due date", selection: $start, displayedComponents: .date)
                        Picker("Repeats", selection: $preset) {
                            ForEach(Self.presets, id: \.id) { Text($0.label).tag($0.id) }
                            if let rule, preset == "kept" { Text(Bills.label(rule.rhythm)).tag("kept") }
                            Text("Custom").tag("custom")
                        }
                        if preset == "custom" { Stepper("Every \(every) \(every == 1 ? "day" : "days")", value: $every, in: 1...365) }
                        Picker("On the due date", selection: $auto) { Text("Add it for me").tag(true); Text("Wait until I pay").tag(false) }
                    } header: { Text("Schedule") } footer: { Text(preview) }
                    Section("Category") { CategoryPicker(chosen: category, keep: rule?.categoryId) { category = $0 }.padding(.vertical, 4) }
                    Section { HStack { Text("Paid with"); Spacer(); PayPill(mode: $mode, account: $account) } }
                    if rule != nil {
                        Section { Toggle("Paused", isOn: $paused) } footer: { Text("Changes apply to future expenses. Ones already added stay as they are.") }
                        Section { Button("Delete Recurring Expense", role: .destructive) { deleting = true } }
                    }
                }
                .listRowBackground(Look.card)
            }
            .kharchlyPage().scrollDismissesKeyboard(.interactively)
            .navigationTitle(rule == nil ? "New Bill" : "Edit Bill").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel", systemImage: "xmark") { dismiss() }.tint(.primary) }
                ToolbarItem(placement: .confirmationAction) { Button("Save", systemImage: "checkmark") { store.save(made); dismiss() }.disabled(!valid) }
            }
            .confirmationDialog("Delete \(rule?.name ?? "this bill")?", isPresented: $deleting, titleVisibility: .visible) { Button("Delete", role: .destructive) { dismiss(); if let rule { store.delete(rule) } } } message: { Text("No more will be added. Expenses it already added stay in History.") }
        }
        .onAppear(perform: fill)
    }
    private func fill() {
        guard !ready else { return }
        ready = true
        guard let rule else { mode = store.data.settings.lastMode; account = store.data.usualAccount(mode); start = Dates.moment(store.today, nil); return }
        name = rule.name; raw = Money.raw(rule.amount); category = rule.categoryId; mode = rule.mode; account = rule.accountId; start = Dates.moment(rule.start, nil); auto = rule.auto; paused = rule.paused
        if rule.rhythm.unit == .days { every = rule.rhythm.every }
        preset = Self.presets.first { $0.rhythm == rule.rhythm }?.id ?? (rule.rhythm.unit == .days ? "custom" : "kept")
    }
    private var preview: String {
        if paused { return "Paused. Nothing is added or due until you turn this off." }
        guard rhythm.every >= 1 else { return "" }
        let r = made, today = store.today
        func near(_ d: ISODate) -> String { Dates.near(d, today) }
        let open = Bills.between(r, after: r.processedThrough, through: today)
        let next = Bills.next(r, after: r.processedThrough.map { $0 > today ? $0 : today } ?? today), second = Bills.next(r, after: next), third = Bills.next(r, after: second)
        var now = ""
        if let first = open.first, let last = open.last {
            if !auto { now = first == today ? "Due today. " : "Due since \(near(first)). " }
            else if open.count > 1 { now = "Adds \(open.count) expenses now, from \(near(first)) to \(near(last)). " }
            else { now = first == today ? "Adds one expense now, for today. " : "Adds one expense now, for \(near(first)). " }
        }
        return "\(now)Next on \(near(next)), then \(near(second)) and \(near(third))."
    }
}

// ---------- reminders ----------

private struct NotAllowed: ViewModifier {
    @Environment(\.openURL) private var openURL
    @Binding var shown: Bool
    func body(content: Content) -> some View {
        content.alert("Notifications are off", isPresented: $shown) {
            Button("Open Settings") { if let url = URL(string: UIApplication.openNotificationSettingsURLString) { openURL(url) } }
            Button("Cancel", role: .cancel) {}
        } message: { Text("Allow notifications for Kharchly in the iPhone's Settings, then turn on reminders here.") }
    }
}
/// Offered once on Bills. Settings has the same switch, and the choices.
private struct ReminderOffer: View {
    @Environment(Store.self) private var store
    @State private var denied = false
    var body: some View {
        Section {
            VStack(alignment: .leading, spacing: 10) {
                Label("Get a reminder before bills are due?", systemImage: "bell").labelStyle(.titleAndIcon)
                HStack(spacing: 10) {
                    Button("Turn On") { Task { denied = !(await Notifier.shared.turnOn()) } }.buttonStyle(.borderedProminent).foregroundStyle(Look.onAccent)
                    Button { store.commit { $0.settings.reminders.asked = true } } label: { Text("Not Now").padding(.horizontal, 18).frame(minHeight: 46).background(.fill.tertiary, in: .capsule).contentShape(.capsule) }.buttonStyle(.plain)
                }
                .buttonBorderShape(.capsule).controlSize(.large)
            }
            .padding(.vertical, 4).modifier(NotAllowed(shown: $denied))
        }
        .listRowBackground(Look.card)
    }
}
struct ReminderSection: View {
    @Environment(Store.self) private var store
    @Environment(\.scenePhase) private var phase
    @State private var denied = false
    @State private var blocked = false
    var body: some View {
        let r = store.data.settings.reminders
        Section {
            Toggle("Remind me about bills", isOn: Binding { r.on } set: { on in
                if on { Task { denied = !(await Notifier.shared.turnOn()) } } else { store.commit { $0.settings.reminders.on = false } }
            })
            .modifier(NotAllowed(shown: $denied))
            .task(id: "\(phase) \(r.on)") { blocked = !(await Notifier.shared.allowed()) }
            if r.on {
                Picker("Early reminder", selection: Binding { r.before } set: { n in store.commit { $0.settings.reminders.before = n } }) { Text("None").tag(0); Text("1 day before").tag(1); Text("2 days before").tag(2); Text("3 days before").tag(3); Text("1 week before").tag(7) }
                DatePicker("Time", selection: Binding { Dates.moment(store.today, r.time) } set: { t in store.commit { $0.settings.reminders.time = Dates.clock(t) } }, displayedComponents: .hourAndMinute)
                if blocked { Button("Allow Notifications") { denied = true } }
            }
        } header: { Text("Bill reminders") } footer: { Text(words(r)) }
    }
    private func words(_ r: ReminderChoice) -> String {
        if !r.on { return "On the day a bill is due, and earlier if you like. Credit cards with a due date are included." }
        if blocked { return "Notifications are off for Kharchly in the iPhone's Settings, so reminders can't show." }
        guard let next = Reminder.plan(store.data, today: store.today, now: Dates.clock()).first else { return "You'll be reminded when a bill is coming up." }
        return "Next reminder: \(next.title), \(Dates.day(next.day, today: store.today)) at \(Dates.moment(next.day, next.time).formatted(date: .omitted, time: .shortened))."
    }
}
