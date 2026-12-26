import Charts
import SwiftUI

struct HomeView: View {
    @Environment(Store.self) private var store
    @Environment(Router.self) private var router
    @State private var picked: MonthKey?
    @State private var explaining = false
    @State private var budgeting = false

    var body: some View {
        let now = Dates.month(store.today), month = min(picked ?? now, now), current = month == now
        let entries = store.costs.within(month), budget = Budget.amount(store.data.settings.budgets, in: month)
        let safe = current ? budget.map { Budget.safe(budget: $0, entries: store.costs, rules: store.data.recurring, today: store.today, holdBills: store.data.settings.holdBills) } : nil
        @Bindable var router = router
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 30) {
                    top(month, spent: entries.total, budget: budget, safe: safe, current: current)
                    CloudNotice()
                    if !entries.isEmpty { SpendChart(entries: store.costs, month: month, today: store.today) { router.page = .insights }.id(month) }
                    if current { due }
                    limits(entries: entries, month: month)
                    if current { recent(month) }
                    if entries.isEmpty { ContentUnavailableView(current ? "No expenses this month" : "Nothing spent", systemImage: "doc.text", description: Text(current ? "Tap + to add your first one." : "There are no expenses in \(Dates.monthLabel(month)).")) }
                }
                .padding(.horizontal, 16).padding(.bottom, 24)
            }
            .background(Look.page)
            .navigationTitle(month.prefix(4) == store.today.prefix(4) ? Dates.monthName(month) : Dates.monthLabel(month))
            .toolbar {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    Button("Show \(Dates.monthLabel(Dates.shift(month, -1)))", systemImage: "chevron.left") { picked = Dates.shift(month, -1) }.tint(.primary).disabled(month <= first)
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
                }
            }
        }
        .sheet(isPresented: $explaining) { if let safe { MathSheet(safe: safe) } }
        .sheet(isPresented: $budgeting) { BudgetSheet() }
    }
    private var first: MonthKey { store.data.entries.map(\.date).min().map(Dates.month) ?? Dates.month(store.today) }

    @ViewBuilder private func top(_ month: MonthKey, spent: Paise, budget: Paise?, safe: Budget.Safe?, current: Bool) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            if let safe {
                Button { explaining = true } label: { HStack(spacing: 6) { Text("Safe to spend today"); Image(systemName: "info.circle") }.font(.subheadline.weight(.medium)).foregroundStyle(Look.second).frame(minHeight: 44) }.accessibilityHint("Shows how this is worked out").padding(.bottom, -10)
                BigAmount(amount: safe.perDay, danger: safe.available < 0)
                Text(line(safe)).font(.subheadline).foregroundStyle(Look.second)
                Tube(whole: safe.budget, spent: safe.spent, held: safe.held, tint: safe.spent > safe.budget ? Look.danger : Look.accent).padding(.top, 8)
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
    private func line(_ s: Budget.Safe) -> String {
        if s.available < 0 { return s.budgetLeft < 0 ? "You're \(Money.inr(-s.budgetLeft)) over your \(Money.inr(s.budget)) budget" : "Bills still due are \(Money.inr(-s.available)) more than what's left" }
        return "\(Money.inr(s.budgetLeft)) left of \(Money.inr(s.budget)), \(s.daysLeft == 1 ? "on the last day of the month" : "with \(s.daysLeft) days to go")"
    }

    @ViewBuilder private var due: some View {
        let bills = Bills.soonest(store.data.recurring, today: store.today, through: Dates.endOfMonth(store.today)).prefix(3)
        if !bills.isEmpty {
            Card(title: "Still due this month", action: ("See All", { router.tab = .bills })) {
                ForEach(bills, id: \.rule.id) { b in
                    let c = store.data.category(b.rule.categoryId), late = b.date < store.today
                    Button { router.show(.bill(b.rule.id)) } label: { HStack(spacing: 12) {
                        IconBadge(icon: c.icon, color: c.color)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(b.rule.name).lineLimit(1)
                            Text(late ? "Overdue since \(Dates.short(b.date, today: store.today))" : b.date == store.today ? "Due today" : "Due \(Dates.short(b.date, today: store.today))").font(.subheadline).foregroundStyle(late ? AnyShapeStyle(Look.danger) : AnyShapeStyle(Look.second))
                        }
                        Spacer(minLength: 8)
                        Text(Money.inr(b.rule.amount))
                    }
                    .padding(.vertical, 9).contentShape(.rect).accessibilityElement(children: .combine) }.buttonStyle(.plain)
                    if b.rule.id != bills.last?.rule.id { Divider().padding(.leading, 50) }
                }
            }
        }
    }
    @ViewBuilder private func limits(entries: [Entry], month: MonthKey) -> some View {
        let list = Budget.limits(store.data.categories, entries, in: month).filter { $0.state != .fine }
        if !list.isEmpty {
            Card(title: "Limits") {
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
        let list = store.data.entries.within(month).newestFirst.prefix(4)
        if !list.isEmpty {
            Card(title: "Recent", action: ("See All", { router.month = nil; router.category = nil; router.tab = .history })) {
                ForEach(list) { e in
                    Button { router.show(.expense(e)) } label: { EntryRow(entry: e).padding(.vertical, 9) }.buttonStyle(.plain)
                    if e.id != list.last?.id { Divider().padding(.leading, 50) }
                }
            }
        }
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
    var safe: Budget.Safe
    var body: some View {
        NavigationStack {
            List {
                Section {
                    LabeledContent("Monthly budget", value: Money.inr(safe.budget))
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
        .presentationDetents([.medium, .large])
    }
}

struct BudgetSheet: View {
    @Environment(Store.self) private var store
    var body: some View {
        let now = Budget.amount(store.data.settings.budgets, in: Dates.month(store.today))
        AmountSheet(title: "Monthly Budget", hint: "Applies from \(Dates.monthName(Dates.month(store.today))) and repeats every month until you change it.", start: now ?? 0, allowZero: now != nil) { $0 > 0 ? "Set \(Money.inr($0))" : now != nil ? "Remove Budget" : "Enter an amount" } save: { store.setBudget($0) }
    }
}
