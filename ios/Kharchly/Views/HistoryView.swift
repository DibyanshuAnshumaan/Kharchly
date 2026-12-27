import SwiftUI

struct HistoryView: View {
    @Environment(Store.self) private var store
    @Environment(Router.self) private var router
    @State private var search = ""
    /// Only expenses with a picture.
    @State private var receipts = false

    private struct Day: Identifiable { var date: ISODate, rows: [Entry]; var id: ISODate { date } }

    var body: some View {
        let now = Dates.month(store.today), month = router.month ?? now
        let query = search.trimmingCharacters(in: .whitespaces).lowercased()
        let inMonth = store.index.entries(month)
        let rows = query.isEmpty ? inMonth.filter { e in (router.category == nil || e.categoryId == router.category) && (!receipts || !store.receipts.of(e.id).isEmpty) } : store.index.search(query)
        NavigationStack {
            List {
                if query.isEmpty { PlainSection { chips(inMonth) } }
                if !rows.isEmpty {
                    Section { LabeledContent { Text(Money.inr(cost(rows))).fontWeight(.semibold).foregroundStyle(.primary) } label: { Text(query.isEmpty ? title(month) : "\(rows.count) \(rows.count == 1 ? "result" : "results")").fontWeight(.semibold) } }.listRowBackground(Color.clear)
                }
                ForEach(days(rows)) { day in
                    Section {
                        ForEach(day.rows) { e in
                            Button { router.show(.expense(e)) } label: { EntryRow(entry: e) }.buttonStyle(.plain)
                                .swipeActions { Button("Delete", systemImage: "trash", role: .destructive) { store.delete(e) } }
                        }
                    } header: { HStack { Text(Dates.day(day.date, today: store.today)); Spacer(); Text(Money.inr(cost(day.rows))) }.foregroundStyle(Look.second) }
                }
                .listRowBackground(Look.card)
            }
            .listSectionSpacing(.compact).kharchlyPage()
            .overlay { if rows.isEmpty { if query.isEmpty { ContentUnavailableView("No expenses", systemImage: "doc.text", description: Text(receipts ? "Nothing with a receipt this month." : router.category == nil ? "Expenses you add will show up here." : "Nothing in this category this month.")) } else { ContentUnavailableView.search(text: search) } } }
            .navigationTitle("History")
            .searchable(text: $search, placement: .navigationBarDrawer(displayMode: .always), prompt: "Search all expenses")
            .toolbar {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    Button("Show \(Dates.monthLabel(Dates.shift(month, -1)))", systemImage: "chevron.left") { step(month, -1, now) }.tint(.primary).disabled(month <= first(now))
                    Button("Show \(Dates.monthLabel(Dates.shift(month, 1)))", systemImage: "chevron.right") { step(month, 1, now) }.tint(.primary).disabled(month >= now)
                }.lighter()
            }
        }
    }
    private func title(_ month: MonthKey) -> String { router.category.map { "\(store.data.category($0).name), \(Dates.monthName(month))" } ?? Dates.monthLabel(month) }
    private func first(_ now: MonthKey) -> MonthKey { store.index.first ?? now }
    private func step(_ month: MonthKey, _ by: Int, _ now: MonthKey) { let next = Dates.shift(month, by); router.month = next >= now ? nil : next; router.category = nil }
    private func cost(_ list: [Entry]) -> Paise { list.reduce(0) { $0 + $1.amount - (store.paidBack[$1.id] ?? 0) } }
    private func days(_ rows: [Entry]) -> [Day] {
        var out: [Day] = []
        for e in rows { if out.last?.date == e.date { out[out.count - 1].rows.append(e) } else { out.append(Day(date: e.date, rows: [e])) } }
        return out
    }
    /// One tap shows one category, or only what has a receipt.
    @ViewBuilder private func chips(_ inMonth: [Entry]) -> some View {
        let used = Set(inMonth.map(\.categoryId)), list = store.data.categories.filter { used.contains($0.id) || $0.id == router.category }.sorted { $0.order < $1.order }, some = receipts || (store.receipts.count > 0 && inMonth.contains { !store.receipts.of($0.id).isEmpty })
        if list.count > 1 || some {
            ScrollView(.horizontal) {
                HStack(spacing: 6) {
                    chip("All", on: router.category == nil && !receipts) { router.category = nil; receipts = false }
                    if some { chip("Receipts", symbol: "paperclip", on: receipts) { receipts.toggle() } }
                    ForEach(list) { c in chip(c.name, on: router.category == c.id) { router.category = router.category == c.id ? nil : c.id } }
                }
            }
            .scrollIndicators(.hidden).scrollClipDisabled()
        }
    }
    private func chip(_ name: String, symbol: String? = nil, on: Bool, _ tap: @escaping () -> Void) -> some View {
        Button(action: tap) {
            HStack(spacing: 5) { if let symbol { Image(systemName: symbol).font(.footnote) }; Text(name) }.font(.subheadline).fontWeight(on ? .semibold : .regular).foregroundStyle(on ? AnyShapeStyle(Look.onAccent) : AnyShapeStyle(.primary))
                .padding(.horizontal, 15).frame(minHeight: 36).background(on ? AnyShapeStyle(Look.accent) : AnyShapeStyle(Look.fill), in: .capsule).frame(minHeight: 46).contentShape(.rect)
        }
        .buttonStyle(.plain).accessibilityAddTraits(on ? .isSelected : [])
    }
}
