import UIKit
import XCTest
@testable import Kharchly

/// The web app's own answers, written by ios/tools/parity.ts. Both apps must always show the same numbers.
final class ParityTests: XCTestCase {
    struct Fixture: Decodable {
        struct Amount: Decodable { var paise: Int, text: String, raw: String }
        struct Clean: Decodable { var text: String, clean: String }
        struct Keys: Decodable { var typed: [String], raw: String, shown: String, paise: Int }
        struct Day: Decodable { var a: String, n: Int, m: Int, plusDays: String, plusMonths: String, today: String, gap: Int, label: String, short: String }
        struct Name: Decodable { var text: String, words: String }
        struct Safe: Decodable { var spent: Int, held: Int, available: Int, daysLeft: Int, perDay: Int, bills: [String] }
        struct Compare: Decodable { var now: Int, before: Int }
        struct Recall: Decodable { var typed: String, found: [[String]] }
        struct Payment: Decodable { var entry: Entry, paid: Recurring, movedEntry: Entry, movedRule: Recurring, start: String, processedThrough: String? }
        struct Answers: Decodable {
            var today: String, added: [[String]], through: [String?], back: [String: Int], costs: [Int], order: [String], budget: Int?, safe: Safe?, due: [String], limits: [[String]]
            var running: [Int], compare: Compare?, old: Compare?, recall: [Recall], payments: [Payment]
            var places: [Place], friends: [Friend], graphs: Graphs, cards: [Card], cardBills: [[String]], bills: [[String]], status: [[String]], moved: [[String?]], guesses: [Guess], plans: [Plan]
        }
        struct Friend: Decodable, Equatable { var id: String, net: Int, theirs: [String], yours: [String], paid: [String] }
        struct Graphs: Decodable { var categories: [String], slices: [String], months: [String], ways: [String], days: [Int], changes: [String], old: [String] }
        struct Split: Decodable { struct Part: Decodable { var id: String, fixed: Int? }; var me: Bool, people: [Part]; var mine: Friends.Split { .init(me: me, people: people.map { .init(id: $0.id, fixed: $0.fixed) }) } }
        struct Sharing: Decodable { var amount: Int, split: Split, shares: [Share]?, back: Split? }
        struct Short: Decodable { var paise: Int, text: String }
        struct Cloud: Decodable {
            struct Typed: Decodable { var text: String, code: String? }
            struct Plan: Decodable { var every: Int, since: Int, last: Int?, due: Bool, late: Bool, old: Bool }
            var code: String, shown: String, typed: [Typed], vault: String, token: String, sealed: String, length: Int, plans: [Plan]
        }
        struct Lock: Decodable { var pin: String, salt: String, hash: String, rounds: Int, waits: [Int] }
        struct Place: Decodable { var id: String, now: Int?, then: Int?, activity: [String] }
        struct Card: Decodable { struct Bill: Decodable { var due: String, state: String, billed: Int?, left: Int? }; var id: String, owed: Int, limit: Int?, free: Int?, used: String?, statement: String?, bill: Bill? }
        struct Guess: Decodable { var amount: Int, categoryId: String, note: String, date: String, rule: String?, due: String?, replaces: String? }
        struct Plan: Decodable { var rule: String, entry: Entry, after: Recurring, drop: [String] }
        struct Sample: Decodable { var backup: JSONValue, answers: [Answers] }
        var amounts: [Amount], clean: [Clean], keys: [Keys], days: [Day], names: [Name], splits: [Sharing], shorts: [Short], cloud: Cloud, pin: Lock, sets: [Sample]
    }
    static let fixture: Fixture = {
        let url = Bundle(for: ParityTests.self).url(forResource: "parity", withExtension: "json")!
        return try! JSONDecoder().decode(Fixture.self, from: Data(contentsOf: url))
    }()
    var f: Fixture { Self.fixture }

    func testMoney() {
        for a in f.amounts { XCTAssertEqual(Money.inr(a.paise), a.text); if a.paise >= 0 { XCTAssertEqual(Money.raw(a.paise), a.raw) } }
        for c in f.clean { XCTAssertEqual(Money.clean(c.text), c.clean, c.text) }
        for k in f.keys {
            var raw = ""
            for x in k.typed { raw = Money.press(raw, x == "back" ? .back : x == "." ? .dot : .digit(Int(x)!)) }
            XCTAssertEqual(raw, k.raw, "\(k.typed)"); XCTAssertEqual(Money.shown(raw), k.shown); XCTAssertEqual(Money.paise(raw), k.paise)
        }
    }
    func testDates() {
        for d in f.days {
            XCTAssertEqual(Dates.add(d.a, days: d.n), d.plusDays); XCTAssertEqual(Dates.add(d.a, months: d.m), d.plusMonths); XCTAssertEqual(Dates.gap(d.a, d.today), d.gap)
            XCTAssertEqual(Dates.day(d.a, today: d.today), d.label); XCTAssertEqual(Dates.short(d.a, today: d.today), d.short); XCTAssertEqual(Dates.date(Dates.number(d.a)), d.a)
        }
        XCTAssertTrue(Dates.isDate("2028-02-29")); XCTAssertFalse(Dates.isDate("2026-02-29")); XCTAssertFalse(Dates.isDate("2026-2-9")); XCTAssertFalse(Dates.isTime("24:00")); XCTAssertTrue(Dates.isTime("23:59"))
        let now = Date(); XCTAssertEqual(Dates.today(Dates.moment(Dates.today(now), Dates.clock(now))), Dates.today(now))
    }
    func testNames() { for n in f.names { XCTAssertEqual(Memory.words(n.text), n.words, n.text) } }

    func testEverySetGivesTheWebAppsAnswers() throws {
        for (i, set) in f.sets.enumerated() {
            let data = try Backup.read(JSONEncoder().encode(set.backup))
            for a in set.answers {
                let at = "set \(i), \(a.today)", month = Dates.month(a.today)
                let caught = Bills.catchUp(data.recurring, today: a.today, now: 5000)
                XCTAssertEqual(caught.entries.map { [$0.id, $0.date, String($0.createdAt)] }, a.added, at)
                let rules = data.recurring.map { r in caught.rules.first { $0.id == r.id } ?? r }, entries = data.entries + caught.entries
                XCTAssertEqual(rules.map(\.processedThrough), a.through, at)
                let back = Friends.paidBack(entries, data.flows), costs = Friends.costs(entries, back)
                XCTAssertEqual(back, a.back, at); XCTAssertEqual(costs.map(\.amount), a.costs, at); XCTAssertEqual(entries.newestFirst.map(\.id), a.order, at)
                let budget = Budget.amount(data.settings.budgets, in: month)
                XCTAssertEqual(budget, a.budget, at)
                if let budget, let want = a.safe {
                    let s = Budget.safe(budget: budget, entries: costs, rules: rules, today: a.today, holdBills: data.settings.holdBills)
                    XCTAssertEqual([s.spent, s.held, s.available, s.daysLeft, s.perDay], [want.spent, want.held, want.available, want.daysLeft, want.perDay], at)
                    XCTAssertEqual(s.bills.map { "\($0.rule.id) \($0.date)" }, want.bills, at)
                }
                XCTAssertEqual(Bills.soonest(rules, today: a.today, through: Dates.add(a.today, days: 40)).map { "\($0.rule.id) \($0.date)" }, a.due, at)
                XCTAssertEqual(Budget.limits(data.categories, costs, in: month).map { [$0.id, String($0.spent), String($0.percent), $0.state.rawValue] }, a.limits, at)
                XCTAssertEqual(Budget.running(costs, month), a.running, at)
                XCTAssertEqual(Budget.compare(costs, month, today: a.today), a.compare.map { Budget.Comparison(now: $0.now, before: $0.before) }, at)
                XCTAssertEqual(Budget.compare(costs, Dates.shift(month, -1), today: a.today), a.old.map { Budget.Comparison(now: $0.now, before: $0.before) }, at)
                for r in a.recall { XCTAssertEqual(Memory.recall(data.entries, typed: r.typed, date: a.today, time: "17:05").map { [$0.key, $0.note, String($0.amount), $0.categoryId, $0.mode.rawValue] }, r.found, "\(at), typed \(r.typed)") }
                for p in a.payments {
                    let undone = Bills.unpay(p.paid, p.entry.link!)
                    XCTAssertEqual([undone.start, undone.processedThrough], [p.start, p.processedThrough], at)
                    var moved = p.entry; moved.date = p.movedEntry.date
                    let after = Bills.plan(moved, old: p.entry, ruleId: p.paid.id, entries: entries + [p.entry], rules: [p.paid])
                    XCTAssertEqual(after.entry, p.movedEntry, at); XCTAssertEqual(after.rules, [p.movedRule], at)
                }
                let tabs = Friends.tabs(entries, data.flows), debts = { (l: [Friends.Debt]) in l.map { "\($0.entry.id) \($0.amount) \($0.left)" } }
                XCTAssertEqual(tabs.keys.sorted().map { id in let t = tabs[id]!; return Fixture.Friend(id: id, net: t.net, theirs: debts(t.theirs), yours: debts(t.yours), paid: t.paid.map(\.id)) }, a.friends, at)
                let here = costs.within(month), changes = { (m: MonthKey) in Insights.changes(costs, m, today: a.today).map { "\($0.categoryId) \($0.now) \($0.before)" } }
                XCTAssertEqual(Insights.byCategory(here).map { "\($0.categoryId) \($0.amount)" }, a.graphs.categories, at); XCTAssertEqual(Insights.slices(here, most: 4).map { "\($0.categoryId ?? "null") \($0.amount)" }, a.graphs.slices, at)
                XCTAssertEqual(Insights.monthly(costs, last: month).map { "\($0.month) \($0.amount)" }, a.graphs.months, at); XCTAssertEqual(Insights.byMode(here).map { "\($0.mode?.rawValue ?? "null") \($0.amount)" }, a.graphs.ways, at)
                XCTAssertEqual(Budget.daily(costs, month), a.graphs.days, at); XCTAssertEqual(changes(month), a.graphs.changes, at); XCTAssertEqual(changes(Dates.shift(month, -1)), a.graphs.old, at)
                var whole = data; whole.entries = entries; whole.recurring = rules
                check(whole, a, at)
            }
        }
    }
    /// Accounts, cards and bills.
    private func check(_ d: AppData, _ a: Fixture.Answers, _ at: String) {
        let month = Dates.month(a.today), text = { (n: Int?) in n.map(String.init) ?? "null" }
        for p in a.places {
            XCTAssertEqual(Balance.of(p.id, d), p.now, "\(at), \(p.id)"); XCTAssertEqual(Balance.of(p.id, d, through: Dates.add(a.today, days: -12)), p.then, "\(at), \(p.id) then")
            XCTAssertEqual(Balance.activity(p.id, d).map { x in switch x.what { case .expense(let e): e.id; case .flow(let f, let change): "flow:\(f.id) \(change)"; case .set: "set" } }, p.activity, "\(at), \(p.id)")
        }
        for c in a.cards {
            let s = Cards.status(d.accounts.first { $0.id == c.id }!, d, today: a.today)
            XCTAssertEqual([s.owed, s.limit, s.free], [c.owed, c.limit, c.free], at); XCTAssertEqual(s.used.map { String(Int(($0 * 1_000_000).rounded())) }, c.used, at); XCTAssertEqual(s.statement, c.statement, at)
            XCTAssertEqual(s.bill.map { "\($0.due) \($0.state.rawValue) \(text($0.billed)) \(text($0.left))" }, c.bill.map { "\($0.due) \($0.state) \(text($0.billed)) \(text($0.left))" }, "\(at), \(c.id)")
        }
        XCTAssertEqual([-1, 0, 1, 2].map { n in Cards.inMonth(Dates.shift(month, n), d, today: a.today).map { "\($0.account.id) \($0.date) \($0.state.rawValue) \(text($0.billed)) \(text($0.left))" } }, a.cardBills, at)
        XCTAssertEqual([-1, 0, 1].map { n in Bills.inMonth(Dates.shift(month, n), entries: d.entries, rules: d.recurring, today: a.today).map { "\($0.id) \($0.rule?.id ?? "-") \($0.date) \($0.amount) \($0.state.rawValue)" } }, a.bills, at)
        XCTAssertEqual(d.recurring.map { r in let s = Bills.status(r, d.entries, today: a.today); return [r.id, s.state.rawValue, s.due, s.paidOn ?? "-", Bills.label(r.rhythm), Dates.near(s.due, a.today)] }, a.status, at)
        XCTAssertEqual(d.recurring.map { r in [Bills.settleOld(r, today: a.today).processedThrough, Bills.skip(r).processedThrough, Bills.nextOpen(Bills.skip(r)), Bills.resume(r, today: a.today).processedThrough] }, a.moved, at)
        for g in a.guesses {
            let m = Bills.suggest(amount: g.amount, categoryId: g.categoryId, note: g.note, date: g.date, entries: d.entries, rules: d.recurring)
            XCTAssertEqual([m?.rule.id, m?.target.due, m?.target.replaces?.id], [g.rule, g.due, g.replaces], "\(at), \(g.note) \(g.amount) on \(g.date)")
        }
        for p in a.plans {
            var draft = p.entry; draft.link = nil; draft.recurringId = nil
            let made = Bills.plan(draft, old: nil, ruleId: p.rule, entries: d.entries, rules: d.recurring)
            XCTAssertEqual(made.entry, p.entry, at); XCTAssertEqual(made.rules, [p.after], at); XCTAssertEqual(made.drop, p.drop, at)
        }
    }
    func testABackupSurvivesTheRoundTrip() throws {
        for set in f.sets {
            let data = try Backup.read(JSONEncoder().encode(set.backup)), file = try Backup.make(data), again = try Backup.read(file)
            XCTAssertEqual(data, again)
            // Every expense keeps every field, empty ones included, or the web app would guess at a missing time.
            let web = set.backup.object?["data"]?.object, mine = try JSONDecoder().decode(JSONValue.self, from: file).object?["data"]?.object
            XCTAssertEqual(web?["entries"], mine?["entries"]); XCTAssertEqual(web?["goals"], mine?["goals"]); XCTAssertEqual(web?["settings"]?.object?["cashOpening"], mine?["settings"]?.object?["cashOpening"])
            // Balances and card details come through whole. A field the web app writes as null may be left out here, which it reads the same way.
            func bare(_ v: JSONValue?) -> [[String: JSONValue]] { (v?.array ?? []).map { ($0.object ?? [:]).compactMapValues { x in x == .null ? nil : x.object.map { .object($0.filter { $0.value != .null }) } ?? x } } }
            XCTAssertEqual(bare(web?["accounts"]), bare(mine?["accounts"])); XCTAssertEqual(bare(web?["flows"]), bare(mine?["flows"])); XCTAssertEqual(bare(web?["recurring"]), bare(mine?["recurring"]))
        }
    }
    func testSplits() {
        for s in f.splits {
            let shares = Friends.shares(s.amount, s.split.mine)
            XCTAssertEqual(shares, s.shares, "\(s.amount) \(s.split)")
            if let shares, let back = s.back { XCTAssertEqual(Friends.split(s.amount, shares), back.mine) }
        }
        for s in f.shorts { XCTAssertEqual(Insights.short(s.paise), s.text) }
    }
    /// One recovery code has to work in both apps.
    func testCloudBackupMatchesTheWebApp() throws {
        let c = f.cloud, keys = Vault.keys(c.code)
        XCTAssertEqual(Vault.show(c.code), c.shown); for t in c.typed { XCTAssertEqual(Vault.read(t.text), t.code, t.text) }
        XCTAssertEqual(keys.vault, c.vault); XCTAssertEqual(keys.token, c.token)
        let opened = try Vault.unseal(c.sealed, keys)
        XCTAssertEqual(String(decoding: opened, as: UTF8.self).utf16.count, c.length); XCTAssertEqual(try Backup.read(opened), try Backup.read(JSONEncoder().encode(f.sets[0].backup)))
        for p in c.plans { let plan = CloudPlan(code: c.code, every: p.every, since: p.since, last: p.last); XCTAssertEqual([plan.isDue("2026-12-25"), plan.isLate("2026-12-25"), plan.isOld("2026-12-25")], [p.due, p.late, p.old], "\(p)") }
        // Our own, there and back. Printed for the web app's code to open.
        let mine = try Vault.seal(Data("Kharchly ₹ दूध".utf8), keys); print("SEEN sealed \(c.code) \(mine)")
        XCTAssertEqual(try Vault.unseal(mine, keys), Data("Kharchly ₹ दूध".utf8)); XCTAssertNotEqual(mine, try Vault.seal(Data("Kharchly ₹ दूध".utf8), keys))
        XCTAssertThrowsError(try Vault.unseal(mine, Vault.keys(Vault.newCode()))); XCTAssertThrowsError(try Vault.unseal("k2." + mine.dropFirst(3), keys)); XCTAssertThrowsError(try Vault.unseal("", keys))
        for i in [3, 25, mine.count - 6] { var bad = Array(mine); bad[i] = bad[i] == "A" ? "B" : "A"; XCTAssertThrowsError(try Vault.unseal(String(bad), keys), "letter \(i) changed") }
        for _ in 0..<50 { let code = Vault.newCode(); XCTAssertEqual(code.count, 28); XCTAssertEqual(Vault.read(Vault.show(code).lowercased()), code) }
        for size in [0, 1, 70_000] { let d = Data((0..<size).map { UInt8($0 * 7 & 0xFF) }); XCTAssertEqual(try Gzip.unpack(Gzip.pack(d)), d) }
    }
    func testThePinMatchesTheWebApp() {
        let kept = PinHash(salt: f.pin.salt, hash: f.pin.hash, rounds: f.pin.rounds)
        XCTAssertTrue(Pin.matches(f.pin.pin, kept)); XCTAssertFalse(Pin.matches("4820", kept)); XCTAssertEqual((0..<9).map(Pin.wait(after:)), f.pin.waits)
        let mine = Pin.make("0007"); XCTAssertTrue(Pin.matches("0007", mine)); XCTAssertFalse(Pin.matches("7", mine)); XCTAssertNotEqual(mine.salt, Pin.make("0007").salt)
    }
    func testBadBackupsAreTurnedAway() throws {
        func fails(_ text: String, _ words: String, line: UInt = #line) { XCTAssertThrowsError(try Backup.read(Data(text.utf8)), line: line) { XCTAssertTrue($0.localizedDescription.contains(words), $0.localizedDescription, line: line) } }
        fails("hello", "isn't a Kharchly backup"); fails(#"{"app":"other","version":4}"#, "isn't a Kharchly backup"); fails(#"{"app":"kharchly","version":99,"data":{}}"#, "newer version"); fails(#"{"app":"kharchly","version":4,"data":{}}"#, "damaged")
        var root = f.sets[0].backup.object!, data = root["data"]!.object!, list = data["entries"]!.array!, first = list[0].object!
        for (key, value) in [("amount", JSONValue.int(-5)), ("amount", .string("9")), ("date", .string("2026-02-31")), ("date", .string("9999-01-01")), ("id", list[1].object!["id"]!)] {
            let was = first[key]!
            first[key] = value; list[0] = .object(first); data["entries"] = .array(list); root["data"] = .object(data)
            XCTAssertThrowsError(try Backup.read(JSONEncoder().encode(JSONValue.object(root))), key)
            first[key] = was
        }
    }
    func testEveryIconExists() { for (name, symbol) in Look.symbols { XCTAssertNotNil(UIImage(systemName: symbol), "\(name): \(symbol)") }
        for symbol in ["house", "clock", "calendar", "wallet.bifold", "plus", "gearshape", "building.columns", "banknote", "creditcard", "arrow.down", "arrow.up", "arrow.left.arrow.right", "equal", "equal.circle", "pencil", "minus.circle", "ellipsis", "bell", "checkmark.circle", "icloud.and.arrow.up", "exclamationmark.icloud", "lock", "key", "faceid", "touchid", "delete.left", "doc.on.doc", "chart.pie", "minus"] { XCTAssertNotNil(UIImage(systemName: symbol), symbol) } }
}
