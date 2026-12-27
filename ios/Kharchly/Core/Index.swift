import Foundation

/// Answers that many screens ask for, worked out the first time one does and kept until something changes.
@MainActor final class Index {
    private let data: AppData, prices: [Entry]
    init(_ data: AppData = AppData(), _ costs: [Entry] = []) { self.data = data; prices = costs }

    private lazy var entriesByMonth = Self.group(data.entries)
    private lazy var costsByMonth = Self.group(prices)
    private var sorted: [MonthKey: [Entry]] = [:]
    private static func group(_ list: [Entry]) -> [MonthKey: [Entry]] {
        var out: [MonthKey: [Entry]] = [:], month = "", rows: [Entry] = []
        // Neighbours are mostly of the same month, so they are handed over together.
        for e in list { if e.date.hasPrefix(month), !month.isEmpty { rows.append(e) } else { if !rows.isEmpty { out[month, default: []] += rows }; month = Dates.month(e.date); rows = [e] } }
        if !rows.isEmpty { out[month, default: []] += rows }
        return out
    }
    /// A month's expenses as they were entered, the latest first.
    func entries(_ month: MonthKey) -> [Entry] { if let s = sorted[month] { return s }; let s = (entriesByMonth[month] ?? []).newestFirst; sorted[month] = s; return s }
    /// The same at what they cost the person, in the order they were added.
    func costs(_ month: MonthKey) -> [Entry] { costsByMonth[month] ?? [] }
    /// A month together with the one before it, which is all that a comparison needs.
    func pair(_ month: MonthKey) -> [Entry] { if let p = pairs[month] { return p }; let p = costs(Dates.shift(month, -1)) + costs(month); pairs[month] = p; return p }
    private var pairs: [MonthKey: [Entry]] = [:]
    /// The month of the first expense.
    private(set) lazy var first: MonthKey? = entriesByMonth.keys.min()

    /// Only the expenses that belong to a bill, which is all that questions about bills need.
    private(set) lazy var billed = data.entries.filter { $0.recurringId != nil || $0.id.hasPrefix("bill:") }
    private(set) lazy var categories = Dictionary(data.categories.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
    private(set) lazy var people = Dictionary(data.people.map { ($0.id, $0.name) }, uniquingKeysWith: { a, _ in a })
    private(set) lazy var tabs = Friends.tabs(data.entries, data.flows)
    private var balances: [String: Paise?] = [:]
    func balance(_ place: String) -> Paise? { if let b = balances[place] { return b }; let b = Balance.of(place, data); balances[place] = .some(b); return b }
    private var cards: [String: Cards.Status] = [:]
    func card(_ a: Account, today: ISODate) -> Cards.Status { let key = "\(a.id) \(today)"; if let s = cards[key] { return s }; let s = Cards.status(a, data, today: today); cards[key] = s; return s }
    /// Past expenses by name, for Quick Add. Those in a category that is still in use.
    private(set) lazy var past: [Memory.Past] = { let known = Set(data.activeCategories.map(\.id)); return Memory.past(data.entries) { known.contains($0.categoryId) } }()
    private var histories: [String: [Balance.Activity]] = [:]
    func activity(_ place: String) -> [Balance.Activity] { if let a = histories[place] { return a }; let a = Balance.activity(place, data); histories[place] = a; return a }
    /// What each expense can be found by, put together on the first search.
    private(set) lazy var words: [String] = {
        let accounts = Dictionary(data.accounts.map { ($0.id, $0.name) }, uniquingKeysWith: { a, _ in a })
        return data.entries.map { e in
            var parts = [e.note, categories[e.categoryId]?.name ?? "Uncategorised", Money.raw(e.amount)]
            if let friend = e.paidBy { parts.append(people[friend] ?? "") } else { parts += [e.mode.label, e.accountId.flatMap { accounts[$0] } ?? ""] }
            for s in e.shares { parts.append(people[s.personId] ?? "") }
            return parts.joined(separator: " ").lowercased()
        }
    }()
    /// Every word has to be there.
    func search(_ query: String) -> [Entry] {
        let wanted = query.replacing("₹", with: "").replacing(",", with: "").split(separator: " ").map(String.init)
        return zip(data.entries, words).compactMap { e, text in wanted.allSatisfy { text.contains($0) } ? e : nil }.newestFirst
    }
}
