import Charts
import SwiftUI

struct HomeView: View {
    @Environment(Store.self) private var store
    @Environment(Router.self) private var router
    @State private var picked: MonthKey?
    @State private var explaining = false
    @State private var budgeting = false

    var body: some View {
        let now = Dates.month(store.today), month = min(picked ?? now, now), current = month == now, s = store.data.settings
        let entries = store.index.costs(month), budget = Budget.amount(s.budgets, in: month), spent = entries.total
        let safe = current ? budget.map { Budget.safe(budget: $0, entries: entries, rules: store.data.recurring, today: store.today, holdBills: s.holdBills) } : nil
        @Bindable var router = router
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 30) {
                    top(month, spent: spent, budget: budget, safe: safe, current: current, hero: s.hero)
                    CloudNotice()
                    ForEach(s.home.filter(\.on)) { row in part(row.id, entries, month, current) }
                    if entries.isEmpty { ContentUnavailableView(current ? "No expenses this month" : "Nothing spent", systemImage: "doc.text", description: Text(current ? "Tap + to add your first one." : "There are no expenses in \(Dates.monthLabel(month)).")) }
                    if current && !entries.isEmpty { Button { router.page = .layout } label: { Text("Edit Home").font(.subheadline).foregroundStyle(Look.second).frame(maxWidth: .infinity, minHeight: 44).contentShape(.rect) }.buttonStyle(.plain).padding(.top, -14) }
                }
                .padding(.horizontal, 16).padding(.bottom, 24)
                .background(alignment: .top) { Glow(mood: budget.flatMap { mood($0, spent, safe) }) }
            }
            .background(Look.page)
            .navigationTitle(month.prefix(4) == store.today.prefix(4) ? Dates.monthName(month) : Dates.monthLabel(month))
            .toolbar {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    Button("Show \(Dates.monthLabel(Dates.shift(month, -1)))", systemImage: "chevron.left") { picked = Dates.shift(month, -1) }.tint(.primary).disabled(month <= store.index.first ?? now)
                    Button("Show \(Dates.monthLabel(Dates.shift(month, 1)))", systemImage: "chevron.right") { picked = Dates.shift(month, 1) }.tint(.primary).disabled(current)
                }
                ToolbarSpacer(.fixed, placement: .topBarTrailing)
                ToolbarItem(placement: .topBarTrailing) { Button("Settings", systemImage: "gearshape") { router.page = .settings }.tint(.primary) }
            }
            .navigationDestination(item: $router.page) { page in
                switch page {
                case .settings: SettingsView()
                case .insights: InsightsView()
                case .cloud: CloudView()
                case .layout: HomeLayoutView()
                case .personalise: PersonaliseView()
                case .receipts: ReceiptsView()
                case .widgets: WidgetsView()
                case .categories: CategoriesView()
                case .recurring: RuleList()
                }
            }
        }
        .sheet(isPresented: $explaining) { if let safe { MathSheet(safe: safe) } }
        .sheet(isPresented: $budgeting) { BudgetSheet() }
    }
    /// Close to the end of the budget, or past it.
    private func mood(_ budget: Paise, _ spent: Paise, _ safe: Budget.Safe?) -> Glow.Mood? {
        if let safe { return safe.available < 0 ? .over : (safe.spent + safe.held) * 100 >= budget * 90 ? .near : nil }
        return spent > budget ? .over : nil
    }
    @ViewBuilder private func part(_ id: HomePart, _ entries: [Entry], _ month: MonthKey, _ current: Bool) -> some View {
        switch id {
        case .graph: if !entries.isEmpty { SpendChart(entries: store.index.pair(month), month: month, today: store.today) { router.page = .insights }.id(month) }
        case .due: if current { due }
        case .limits: limits(entries: entries, month: month, current: current)
        case .recent: if current { recent(month) }
        case .accounts: if current { balances }
        case .friends: if current { friends }
        case .goals: if current { goals }
        }
    }

    @ViewBuilder private func top(_ month: MonthKey, spent: Paise, budget: Paise?, safe: Budget.Safe?, current: Bool, hero: Hero) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            if let safe {
                let (title, amount, line) = words(safe, hero, month), past = safe.budgetLeft < 0
                Button { explaining = true } label: { HStack(spacing: 6) { Text(title); Image(systemName: "info.circle") }.font(.subheadline.weight(.medium)).foregroundStyle(Look.second).frame(minHeight: 44).contentShape(.rect) }.buttonStyle(.plain).accessibilityHint("Shows how this is worked out").padding(.bottom, -10)
                BigAmount(amount: amount, danger: hero == .spent ? past : safe.available < 0)
                Text(line).font(.subheadline).foregroundStyle(Look.second)
                Tube(whole: safe.budget, spent: safe.spent, held: safe.held, tint: past ? Look.danger : Look.accent).padding(.top, 8)
            } else {
                Text("Spent in \(Dates.monthName(month))").font(.subheadline.weight(.medium)).foregroundStyle(Look.second)
                BigAmount(amount: spent, danger: false)
                if let budget {
                    Text(budget >= spent ? "\(Money.inr(budget - spent)) left of your \(Money.inr(budget)) budget" : "\(Money.inr(spent - budget)) over your \(Money.inr(budget)) budget").font(.subheadline).foregroundStyle(Look.second)
                    Tube(whole: budget, spent: spent, tint: spent > budget ? Look.danger : Look.accent).padding(.top, 8)
                } else if current {
                    Text("Set a monthly budget to see how much you can safely spend each day.").font(.subheadline).foregroundStyle(Look.second)
                    MainButton(title: "Set Monthly Budget") { budgeting = true }.padding(.top, 8)
                } else { Text("No budget was set for this month.").font(.subheadline).foregroundStyle(Look.second) }
            }
        }
    }
    /// The number the person chose for the top, and one line that says the rest.
    private func words(_ s: Budget.Safe, _ hero: Hero, _ month: MonthKey) -> (String, Paise, String) {
        let past = s.budgetLeft < 0, over = s.available < 0, after = s.daysLeft == 1 ? "on the last day of the month" : "with \(s.daysLeft) days to go"
        let left = "\(Money.inr(s.budgetLeft)) left of \(Money.inr(s.budget)), \(after)", tooMuch = "You're \(Money.inr(-s.budgetLeft)) over your \(Money.inr(s.budget)) budget"
        switch hero {
        case .spent: return ("Spent in \(Dates.monthName(month))", s.spent, past ? tooMuch : left)
        case .left: return (past ? "Over budget" : "Left this month", abs(s.budgetLeft), past ? "You planned \(Money.inr(s.budget)) and spent \(Money.inr(s.spent))" : over ? "Bills still due are \(Money.inr(-s.available)) more than this" : "\(Money.inr(s.perDay)) a day, \(after)")
        case .safe: return ("Safe to spend today", s.perDay, over ? (past ? tooMuch : "Bills still due are \(Money.inr(-s.available)) more than what's left") : left)
        }
    }

    /// Only what needs a look: late first, then the soonest. A card's bill joins a week ahead.
    private struct Due: Identifiable { var id: String, name: String, symbol: String, color: Color, date: ISODate, amount: Paise?, open: Panel.What?, place: String? }
    @ViewBuilder private var due: some View {
        let today = store.today
        let bills = Bills.soonest(store.data.recurring, today: today, through: Dates.endOfMonth(today)).map { b in
            let c = store.index.categories[b.rule.categoryId] ?? .unknown
            return Due(id: b.rule.id, name: b.rule.name, symbol: Look.symbol(c.icon), color: Look.color(c.color), date: b.date, amount: b.rule.amount, open: .bill(b.rule.id), place: nil)
        }
        let cards = Cards.inMonth(Dates.month(today), store.data, today: today).filter { $0.state != .paid && Dates.gap(today, $0.date) <= 7 }.map { Due(id: "card \($0.account.id)", name: "\($0.account.name) bill", symbol: "creditcard", color: Look.second, date: $0.date, amount: $0.left, open: nil, place: $0.account.id) }
        let list = (cards + bills).stableSorted { $0.date < $1.date }.prefix(3)
        if !list.isEmpty {
            Card(title: "Still due this month", action: ("See All", { router.tab = .bills })) {
                ForEach(list) { b in
                    let late = b.date < today
                    Button { if let what = b.open { router.show(what) } else if let place = b.place { router.places = [place]; router.tab = .money } } label: { HStack(spacing: 12) {
                        SymbolBadge(symbol: b.symbol, tint: b.color)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(b.name).lineLimit(1)
                            Text(late ? "Overdue since \(Dates.short(b.date, today: today))" : b.date == today ? "Due today" : "Due \(Dates.short(b.date, today: today))").font(.subheadline).foregroundStyle(late ? AnyShapeStyle(Look.danger) : AnyShapeStyle(Look.second))
                        }
                        Spacer(minLength: 8)
                        if let amount = b.amount { Text(Money.inr(amount)) }
                    }
                    .padding(.vertical, 9).contentShape(.rect).accessibilityElement(children: .combine) }.buttonStyle(.plain)
                    if b.id != list.last?.id { Divider().padding(.leading, 50) }
                }
            }
        }
    }
    @ViewBuilder private func limits(entries: [Entry], month: MonthKey, current: Bool) -> some View {
        let list = Budget.limits(store.data.categories, entries, in: month).filter { $0.state != .fine }
        if !list.isEmpty {
            Card(title: "Limits", action: current ? ("Manage", { router.page = .categories }) : nil) {
                ForEach(list) { l in
                    Button { router.month = month; router.category = l.id; router.tab = .history } label: {
                        VStack(alignment: .leading, spacing: 7) {
                            HStack { Text(l.category.name); Spacer(); Text("\(Money.inr(l.spent)) of \(Money.inr(l.limit))").font(.subheadline).foregroundStyle(Look.second) }
                            Tube(whole: l.limit, spent: l.spent, tint: l.state == .over ? Look.danger : Look.amber)
                            Text(l.left < 0 ? "\(Money.inr(-l.left)) over" : "\(Money.inr(l.left)) left").font(.subheadline).foregroundStyle(l.state == .over ? AnyShapeStyle(Look.danger) : AnyShapeStyle(Look.second))
                        }
                        .padding(.vertical, 10).contentShape(.rect)
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }
    @ViewBuilder private func recent(_ month: MonthKey) -> some View {
        let list = store.index.entries(month).prefix(4)
        if !list.isEmpty {
            Card(title: "Recent", action: ("See All", { router.month = nil; router.category = nil; router.tab = .history })) {
                ForEach(list) { e in
                    Button { router.show(.expense(e)) } label: { EntryRow(entry: e).padding(.vertical, 9) }.buttonStyle(.plain)
                    if e.id != list.last?.id { Divider().padding(.leading, 50) }
                }
            }
        }
    }
    private func open(_ place: String) { router.places = [place]; router.tab = .money }
    @ViewBuilder private var balances: some View {
        let places = (store.data.activeAccounts.map { (id: $0.id, name: $0.name, card: $0.isCard) } + [(id: Balance.cash, name: "Cash", card: false)]).filter { store.index.balance($0.id) != nil }
        Card(title: "Balances", action: ("See All", { router.places = []; router.tab = .money })) {
            if places.isEmpty { Button { router.places = []; router.tab = .money } label: { VStack(alignment: .leading, spacing: 1) { Text("No balances yet"); Text("Enter what an account holds, in Money").font(.subheadline).foregroundStyle(Look.second) }.frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 11).contentShape(.rect) }.buttonStyle(.plain) }
            ForEach(places, id: \.id) { p in
                let balance = store.index.balance(p.id) ?? 0
                Button { open(p.id) } label: {
                    HStack(spacing: 12) {
                        SymbolBadge(symbol: p.id == Balance.cash ? "banknote" : p.card ? "creditcard" : "building.columns", tint: Look.color(p.id == Balance.cash ? "aqua" : p.card ? "magenta" : "violet"))
                        VStack(alignment: .leading, spacing: 1) { Text(p.name).lineLimit(1); if p.card { Text("Owed").font(.subheadline).foregroundStyle(Look.second) } }
                        Spacer(minLength: 8)
                        Text(Money.inr(p.card ? -balance : balance)).foregroundStyle(!p.card && balance < 0 ? AnyShapeStyle(Look.danger) : AnyShapeStyle(.primary))
                    }
                    .padding(.vertical, 9).contentShape(.rect).accessibilityElement(children: .combine)
                }
                .buttonStyle(.plain)
                if p.id != places.last?.id { Divider().padding(.leading, 50) }
            }
        }
    }
    @ViewBuilder private var friends: some View {
        let list = FriendRow.all(store).filter { $0.net != 0 }
        if !list.isEmpty {
            Card(title: "Friends") {
                ForEach(list, id: \.person.id) { f in
                    Button { open("friend:\(f.person.id)") } label: { FriendRow(person: f.person, net: f.net).padding(.vertical, 9).contentShape(.rect) }.buttonStyle(.plain)
                    if f.person.id != list.last?.person.id { Divider().padding(.leading, 50) }
                }
            }
        }
    }
    @ViewBuilder private var goals: some View {
        let list = store.data.goals.stableSorted { $0.createdAt < $1.createdAt }
        if !list.isEmpty {
            Card(title: "Goals", action: ("New Goal", { router.show(.goalForm(nil)) })) {
                ForEach(list) { g in
                    Button { router.show(.goal(g.id)) } label: { GoalRow(goal: g).padding(.vertical, 10) }.buttonStyle(.plain)
                    if g.id != list.last?.id { Divider().padding(.leading, 50) }
                }
            }
        }
    }
}

/// The soft light behind the top of Home. Calm, close to the end of the budget, or past it.
private struct Glow: View {
    enum Mood { case near, over }
    var mood: Mood?
    var body: some View {
        let tint = mood == .over ? Look.danger : mood == .near ? Look.amber : Look.accent
        RadialGradient(colors: [tint.opacity(0.19), tint.opacity(0)], center: UnitPoint(x: 0.24, y: 0.5), startRadius: 0, endRadius: 230).frame(height: 460).offset(y: -170).allowsHitTesting(false).accessibilityHidden(true)
    }
}

struct BigAmount: View {
    var amount: Paise, danger: Bool
    @ScaledMetric(relativeTo: .largeTitle) private var size = 64
    var body: some View {
        let text = Money.inr(amount)
        HStack(alignment: .firstTextBaseline, spacing: 2) {
            Text(text.prefix { !$0.isNumber }).font(.system(size: size * 0.5, weight: .medium)).foregroundStyle(Look.second)
            Text(text.drop { !$0.isNumber }).font(.system(size: size, weight: .semibold)).tracking(-2).foregroundStyle(danger ? AnyShapeStyle(Look.danger) : AnyShapeStyle(.primary))
        }
        .lineLimit(1).minimumScaleFactor(0.4).accessibilityElement(children: .ignore).accessibilityLabel(text)
    }
}

struct Card<Content: View>: View {
    var title: String
    var action: (String, () -> Void)?
    @ViewBuilder var content: Content
    init(title: String, action: (String, () -> Void)? = nil, @ViewBuilder content: () -> Content) { self.title = title; self.action = action; self.content = content() }
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack { Text(title).font(.headline).accessibilityAddTraits(.isHeader); Spacer(); if let action { TextButton(title: action.0, action: action.1) } }.frame(minHeight: 44)
            VStack(alignment: .leading, spacing: 0) { content }.padding(.horizontal, 16).background(Look.card, in: .rect(cornerRadius: 26))
        }
    }
}

/// This month's spending as it adds up, beside the month before. Drag along it to read a day.
struct SpendChart: View {
    var entries: [Entry], month: MonthKey, today: ISODate
    /// Opens Insights.
    var more: () -> Void
    @State private var day: Int?
    var body: some View {
        let through = month == Dates.month(today) ? Dates.parts(today).d : Dates.length(month), previous = Dates.shift(month, -1)
        let now = Array(Budget.running(entries, month).prefix(through)), old = Budget.running(entries, previous), against = Budget.compare(entries, month, today: today)
        let at = day.map { max(1, min(through, $0)) }
        VStack(alignment: .leading, spacing: 10) {
            HStack { Text("Spending").font(.headline).accessibilityAddTraits(.isHeader); Spacer(); TextButton(title: "Insights", action: more) }.padding(.bottom, -14)
            ViewThatFits(in: .horizontal) { HStack { head(at, now, old, against, previous) }; VStack(alignment: .leading) { head(at, now, old, against, previous) } }.font(.subheadline)
            Chart {
                if against != nil { ForEach(old.indices, id: \.self) { i in LineMark(x: .value("Day", i + 1), y: .value("Spent", old[i]), series: .value("Month", "before")).foregroundStyle(Look.second).lineStyle(StrokeStyle(lineWidth: 1.2, dash: [2, 4])) } }
                ForEach(now.indices, id: \.self) { i in
                    AreaMark(x: .value("Day", i + 1), y: .value("Spent", now[i])).foregroundStyle(LinearGradient(colors: [Look.accent.opacity(0.28), Look.accent.opacity(0.02)], startPoint: .top, endPoint: .bottom))
                    LineMark(x: .value("Day", i + 1), y: .value("Spent", now[i]), series: .value("Month", "now")).foregroundStyle(Look.accent).lineStyle(StrokeStyle(lineWidth: 2.4, lineCap: .round, lineJoin: .round))
                }
                PointMark(x: .value("Day", at ?? through), y: .value("Spent", now[(at ?? through) - 1])).foregroundStyle(Look.accent).symbolSize(70)
            }
            .chartXScale(domain: 1...max(31, through)).chartYAxis(.hidden)
            .chartXAxis { AxisMarks(values: [1, Dates.length(month)]) { v in AxisValueLabel(anchor: v.index == 0 ? .topLeading : .topTrailing) { if let d = v.as(Int.self) { Text(d == 1 ? "1 \(Dates.monthName(month).prefix(3))" : "\(d)") } } } }
            .chartXSelection(value: $day)
            .frame(height: 130)
            .accessibilityElement(children: .ignore).accessibilityLabel("Spending so far").accessibilityValue("\(Money.inr(now.last ?? 0)) by day \(through)")
        }
    }
    @ViewBuilder private func head(_ at: Int?, _ now: [Paise], _ old: [Paise], _ against: Budget.Comparison?, _ previous: MonthKey) -> some View {
        let name = Dates.monthName(previous)
        if let at {
            Text("\(at) \(Dates.monthName(month).prefix(3))").fontWeight(.semibold)
            Spacer(minLength: 0)
            HStack(spacing: 4) { Text(Money.inr(now[at - 1])).fontWeight(.semibold); if against != nil { Text("· \(name.prefix(3)) \(Money.inr(old[min(at, old.count) - 1]))").foregroundStyle(Look.second) } }
        } else {
            if let a = against { Text(a.now == a.before ? "Same as \(name)" : "\(Money.inr(abs(a.now - a.before))) \(a.now > a.before ? "more" : "less") than \(name)").foregroundStyle(Look.second) }
        }
    }
}

struct MathSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(Store.self) private var store
    @State private var budgeting = false
    var safe: Budget.Safe
    var body: some View {
        NavigationStack {
            List {
                Section {
                    Button { budgeting = true } label: { LabeledContent("Monthly budget") { Text(Money.inr(safe.budget)); Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary) }.contentShape(.rect) }.buttonStyle(.plain)
                    LabeledContent("Spent so far", value: Money.inr(-safe.spent))
                    if safe.held > 0 { LabeledContent("Bills still due this month", value: Money.inr(-safe.held)) }
                    LabeledContent("Left to spend", value: Money.inr(safe.available)).bold()
                }
                if safe.held > 0 { Section("Bills held back") { ForEach(safe.bills, id: \.self) { b in LabeledContent { Text(Money.inr(b.rule.amount)) } label: { Text(b.rule.name); Text(Dates.day(b.date, today: store.today)) } } } }
                Section {
                    LabeledContent("Days left, counting today", value: "÷ \(safe.daysLeft)")
                    LabeledContent("Safe to spend per day", value: Money.inr(safe.perDay)).bold()
                } footer: { Text(safe.available > 0 ? "Rounded down to a whole rupee." : "Nothing is left to spend this month, so this shows ₹0.") }
            }
            .navigationTitle("Safe to Spend").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done", systemImage: "checkmark") { dismiss() } } }
        }
        .presentationDetents([.medium, .large]).sheet(isPresented: $budgeting) { BudgetSheet() }
    }
}

struct BudgetSheet: View {
    @Environment(Store.self) private var store
    var body: some View {
        let now = Budget.amount(store.data.settings.budgets, in: Dates.month(store.today))
        AmountSheet(title: "Monthly Budget", hint: "Applies from \(Dates.monthName(Dates.month(store.today))) and repeats every month until you change it.", start: now ?? 0, allowZero: now != nil) { $0 > 0 ? "Set \(Money.inr($0))" : now != nil ? "Remove Budget" : "Enter an amount" } save: { store.setBudget($0) }
    }
}
