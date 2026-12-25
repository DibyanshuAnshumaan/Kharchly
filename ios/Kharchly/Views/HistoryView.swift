import SwiftUI

struct HistoryView: View {
    @Environment(Store.self) private var store
    @Environment(Router.self) private var router
    @State private var search = ""

    private struct Day: Identifiable { var date: ISODate, rows: [Entry]; var id: ISODate { date } }

    var body: some View {
        let now = Dates.month(store.today), month = router.month ?? now
        let query = search.trimmingCharacters(in: .whitespaces).lowercased()
        let inMonth = store.data.entries.within(month)
        let rows = (query.isEmpty ? router.category.map { c in inMonth.filter { $0.categoryId == c } } ?? inMonth : matches(query)).newestFirst
        NavigationStack {
            List {
                if !rows.isEmpty {
                    Section { LabeledContent { Text(Money.inr(cost(rows))).fontWeight(.semibold).foregroundStyle(.primary) } label: { Text(query.isEmpty ? title(month) : "\(rows.count) \(rows.count == 1 ? "result" : "results")").fontWeight(.semibold) } }.listRowBackground(Color.clear)
                }
                ForEach(days(rows)) { day in
                    Section {
                        ForEach(day.rows) { e in
                            Button { router.editor = Editor(entry: e) } label: { EntryRow(entry: e) }.buttonStyle(.plain)
                                .swipeActions { Button("Delete", systemImage: "trash", role: .destructive) { store.delete(e) } }
                        }
                    } header: { HStack { Text(Dates.day(day.date, today: store.today)); Spacer(); Text(Money.inr(cost(day.rows))) }.foregroundStyle(Look.second) }
                }
                .listRowBackground(Look.card)
            }
            .listSectionSpacing(.compact).kharchlyPage()
            .overlay { if rows.isEmpty { if query.isEmpty { ContentUnavailableView("No expenses", systemImage: "doc.text", description: Text(router.category == nil ? "Expenses you add will show up here." : "Nothing in this category this month.")) } else { ContentUnavailableView.search(text: search) } } }
            .navigationTitle("History")
            .searchable(text: $search, placement: .navigationBarDrawer(displayMode: .always), prompt: "Search all expenses")
            .toolbar {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    Button("Show \(Dates.monthLabel(Dates.shift(month, -1)))", systemImage: "chevron.left") { step(month, -1, now) }.tint(.primary).disabled(month <= first(now))
                    Button("Show \(Dates.monthLabel(Dates.shift(month, 1)))", systemImage: "chevron.right") { step(month, 1, now) }.tint(.primary).disabled(month >= now)
                }
                ToolbarSpacer(.fixed, placement: .topBarTrailing)
                ToolbarItem(placement: .topBarTrailing) {
                    @Bindable var router = router
                    Menu("Filter by category", systemImage: router.category == nil ? "line.3.horizontal.decrease" : "line.3.horizontal.decrease.circle.fill") {
                        Picker("Category", selection: $router.category) {
                            Text("All").tag(String?.none)
                            let used = Set(inMonth.map(\.categoryId))
                            ForEach(store.data.categories.filter { used.contains($0.id) || $0.id == router.category }.sorted { $0.order < $1.order }) { Label($0.name, systemImage: Look.symbol($0.icon)).tag(String?.some($0.id)) }
                        }
                    }
                    .tint(router.category == nil ? Color.primary : Look.accent)
                }
            }
        }
    }
    private func title(_ month: MonthKey) -> String { router.category.map { "\(store.data.category($0).name), \(Dates.monthName(month))" } ?? Dates.monthLabel(month) }
    private func first(_ now: MonthKey) -> MonthKey { store.data.entries.map(\.date).min().map(Dates.month) ?? now }
    private func step(_ month: MonthKey, _ by: Int, _ now: MonthKey) { let next = Dates.shift(month, by); router.month = next >= now ? nil : next; router.category = nil }
    private func cost(_ list: [Entry]) -> Paise { list.reduce(0) { $0 + $1.amount - (store.paidBack[$1.id] ?? 0) } }
    private func days(_ rows: [Entry]) -> [Day] {
        var out: [Day] = []
        for e in rows { if out.last?.date == e.date { out[out.count - 1].rows.append(e) } else { out.append(Day(date: e.date, rows: [e])) } }
        return out
    }
    /// Looks at the note, category, way of paying, account, friends and amount. Every word has to be there.
    private func matches(_ query: String) -> [Entry] {
        let words = query.replacing("₹", with: "").replacing(",", with: "").split(separator: " ")
        let categories = Dictionary(store.data.categories.map { ($0.id, $0.name) }, uniquingKeysWith: { a, _ in a }), accounts = Dictionary(store.data.accounts.map { ($0.id, $0.name) }, uniquingKeysWith: { a, _ in a }), people = Dictionary(store.data.people.map { ($0.id, $0.name) }, uniquingKeysWith: { a, _ in a })
        return store.data.entries.filter { e in
            var parts = [e.note, categories[e.categoryId] ?? "Uncategorised", Money.raw(e.amount)]
            if let friend = e.paidBy { parts.append(people[friend] ?? "") } else { parts += [e.mode.label, e.accountId.flatMap { accounts[$0] } ?? ""] }
            parts += e.shares.map { people[$0.personId] ?? "" }
            let text = parts.joined(separator: " ").lowercased()
            return words.allSatisfy { text.contains($0) }
        }
    }
}
