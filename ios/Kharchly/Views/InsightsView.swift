import Charts
import SwiftUI

struct InsightsView: View {
    @Environment(Store.self) private var store
    @Environment(Router.self) private var router
    @State private var picked: MonthKey?
    @State private var more = false

    var body: some View {
        let now = Dates.month(store.today), month = min(picked ?? now, now), all = store.costs, pair = store.index.pair(month), entries = store.index.costs(month), spent = entries.total
        let title = month.prefix(4) == store.today.prefix(4) ? Dates.monthName(month) : Dates.monthLabel(month)
        ScrollView {
            VStack(alignment: .leading, spacing: 30) {
                if spent > 0 { VStack(spacing: 16) { ring(entries, pair, spent, title, month); categories(entries, pair, spent, month) } } else {
                    ContentUnavailableView(month == now ? "No expenses this month" : "Nothing spent in \(title)", systemImage: "chart.pie", description: Text(month == now ? "Tap + to add one, and the graphs start here." : ""))
                }
                if !all.isEmpty { Section { MonthBars(rows: Insights.monthly(all, last: month < Dates.shift(now, -5) ? Dates.shift(month, 5) : now), month: month) { picked = $0 == now ? nil : $0 } } header: { heading("Six months") } }
                if spent > 0 {
                    if more { details(entries, month, now) } else { TextButton(title: "Show More") { more = true }.frame(maxWidth: .infinity) }
                }
            }
            .padding(.horizontal, 16).padding(.bottom, 24)
        }
        .background(Look.page).navigationTitle("Insights").navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                Button("Show \(Dates.monthLabel(Dates.shift(month, -1)))", systemImage: "chevron.left") { picked = Dates.shift(month, -1) }.tint(.primary).disabled(month <= (store.index.first ?? now))
                Button("Show \(Dates.monthLabel(Dates.shift(month, 1)))", systemImage: "chevron.right") { let m = Dates.shift(month, 1); picked = m == now ? nil : m }.tint(.primary).disabled(month == now)
            }
        }
    }
    private func heading(_ text: String) -> some View { Text(text).font(.headline).accessibilityAddTraits(.isHeader).padding(.bottom, -18) }

    private func ring(_ entries: [Entry], _ pair: [Entry], _ spent: Paise, _ title: String, _ month: MonthKey) -> some View {
        VStack(spacing: 12) {
            Chart(Insights.slices(entries)) { s in
                SectorMark(angle: .value("Spent", s.amount), innerRadius: .ratio(0.74), angularInset: 1.5).cornerRadius(5).foregroundStyle(s.categoryId.map { Look.color(store.data.category($0).color) } ?? Look.second.opacity(0.5))
            }
            .chartLegend(.hidden).frame(height: 230)
            .overlay { VStack(spacing: 2) { Text("Spent in \(title)").font(.subheadline).foregroundStyle(Look.second); Text(Money.inr(spent)).font(.title.weight(.semibold)).minimumScaleFactor(0.5).lineLimit(1) }.padding(.horizontal, 60) }
            .accessibilityElement(children: .ignore).accessibilityLabel("Spent in \(title)").accessibilityValue(Money.inr(spent))
            if let a = Budget.compare(pair, month, today: store.today) {
                let gap = a.now - a.before, when = "\(month == Dates.month(store.today) && Dates.parts(store.today).d < Dates.length(month) ? "this time in" : "in") \(Dates.monthName(Dates.shift(month, -1)))"
                Text(gap == 0 ? "The same as \(when)" : "\(Money.inr(abs(gap))) \(gap > 0 ? "more" : "less") than \(when)").font(.subheadline).foregroundStyle(Look.second)
            }
        }
        .padding(.top, 8)
    }
    private func categories(_ entries: [Entry], _ pair: [Entry], _ spent: Paise, _ month: MonthKey) -> some View {
        let rows = Insights.byCategory(entries), was = Insights.changes(pair, month, today: store.today), compared = Budget.compare(pair, month, today: store.today) != nil
        return VStack(spacing: 0) {
            ForEach(rows) { r in
                let c = store.data.category(r.categoryId), share = Double(r.amount) / Double(spent) * 100, before = was.first { $0.categoryId == r.categoryId }?.before
                let gap = before.map { r.amount - $0 } ?? 0
                Button { router.month = month; router.category = r.categoryId; router.tab = .history } label: {
                    HStack(spacing: 12) {
                        Circle().fill(Look.color(c.color)).frame(width: 11, height: 11)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(c.name).lineLimit(1)
                            Text([share < 1 ? "Under 1%" : "\(Int(share.rounded()))%", compared && gap != 0 ? "\(Money.inr(abs(gap))) \(gap > 0 ? "more" : "less")" : nil].compactMap { $0 }.joined(separator: " · ")).font(.subheadline).foregroundStyle(Look.second)
                        }
                        Spacer(minLength: 8)
                        Text(Money.inr(r.amount))
                        Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary)
                    }
                    .padding(.vertical, 9).contentShape(.rect).accessibilityElement(children: .combine)
                }
                .buttonStyle(.plain)
                if r.id != rows.last?.id { Divider().padding(.leading, 23) }
            }
        }
        .padding(.horizontal, 16).background(Look.card, in: .rect(cornerRadius: 26))
    }
    @ViewBuilder private func details(_ entries: [Entry], _ month: MonthKey, _ now: MonthKey) -> some View {
        Section { DayBars(days: Budget.daily(entries, month), month: month, through: month == now ? Dates.parts(store.today).d : Dates.length(month)).id(month) } header: { heading("Day by day") }
        Card(title: "How you paid") {
            let ways = Insights.byMode(entries)
            ForEach(ways) { w in LabeledContent(w.mode?.label ?? "Paid by friends", value: Money.inr(w.amount)).frame(minHeight: 48); if w.id != ways.last?.id { Divider() } }
        }
        Card(title: "Biggest expenses") {
            let cost = Dictionary(entries.map { ($0.id, $0.amount) }, uniquingKeysWith: { a, _ in a })
            let biggest = store.index.entries(month).filter { (cost[$0.id] ?? 0) > 0 }.stableSorted { cost[$0.id]! > cost[$1.id]! }.prefix(5)
            ForEach(biggest) { e in
                Button { router.show(.expense(e)) } label: { EntryRow(entry: e, dated: true).padding(.vertical, 9) }.buttonStyle(.plain)
                if e.id != biggest.last?.id { Divider().padding(.leading, 50) }
            }
        }
    }
}

/// Six bars. Tap one to see that month.
private struct MonthBars: View {
    var rows: [Insights.Month], month: MonthKey
    var pick: (MonthKey) -> Void
    var body: some View {
        let top = max(1, rows.map(\.amount).max() ?? 1)
        HStack(alignment: .bottom, spacing: 8) {
            ForEach(rows) { r in
                let on = r.month == month
                Button { pick(r.month) } label: {
                    VStack(spacing: 6) {
                        Text(r.amount > 0 ? Money.short(r.amount) : "").font(.caption).foregroundStyle(on ? AnyShapeStyle(.primary) : AnyShapeStyle(Look.second)).lineLimit(1).minimumScaleFactor(0.7)
                        RoundedRectangle(cornerRadius: 9).fill(on ? AnyShapeStyle(Look.accent) : AnyShapeStyle(Look.accent.opacity(0.28))).frame(height: max(4, 118 * CGFloat(r.amount) / CGFloat(top)))
                        Text(Dates.monthName(r.month).prefix(3)).font(.caption).fontWeight(on ? .semibold : .regular).foregroundStyle(on ? AnyShapeStyle(.primary) : AnyShapeStyle(Look.second))
                    }
                    .frame(maxWidth: .infinity).contentShape(.rect)
                }
                .buttonStyle(.plain).disabled(r.amount == 0).accessibilityLabel("\(Dates.monthLabel(r.month)), \(Money.inr(r.amount))").accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .frame(height: 170, alignment: .bottom)
    }
}

/// Spending on each day. Drag along it to read one.
private struct DayBars: View {
    var days: [Paise], month: MonthKey, through: Int
    @State private var day: Int?
    var body: some View {
        let at = day.map { max(1, min(through, $0)) }
        VStack(alignment: .leading, spacing: 8) {
            Text(at.map { "\($0) \(Dates.monthName(month).prefix(3)): \(Money.inr(days[$0 - 1]))" } ?? "\(Money.inr(days.prefix(through).reduce(0, +) / max(1, through) / 100 * 100)) a day on average").font(.subheadline).foregroundStyle(at == nil ? AnyShapeStyle(Look.second) : AnyShapeStyle(.primary))
            Chart(days.indices, id: \.self) { i in BarMark(x: .value("Day", i + 1), y: .value("Spent", days[i]), width: .fixed(6.5)).cornerRadius(3).foregroundStyle(at == nil || at == i + 1 ? Look.accent : Look.accent.opacity(0.28)) }
                .chartXScale(domain: 0...(days.count + 1)).chartYAxis(.hidden).chartXSelection(value: $day)
                .chartXAxis { AxisMarks(values: [1, 8, 15, 22, 29]) { AxisValueLabel() } }
                .frame(height: 120).accessibilityLabel("Spending on each day")
        }
    }
}
