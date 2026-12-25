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
        }
        struct Sample: Decodable { var backup: JSONValue, answers: [Answers] }
        var amounts: [Amount], clean: [Clean], keys: [Keys], days: [Day], names: [Name], sets: [Sample]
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
                    let after = Bills.edited(moved, rules: [p.paid])
                    XCTAssertEqual(after.entry, p.movedEntry, at); XCTAssertEqual(after.rule, p.movedRule, at)
                }
            }
        }
    }
    func testABackupSurvivesTheRoundTrip() throws {
        for set in f.sets {
            let data = try Backup.read(JSONEncoder().encode(set.backup)), file = try Backup.make(data), again = try Backup.read(file)
            XCTAssertEqual(data, again)
            // Every expense keeps every field, empty ones included, or the web app would guess at a missing time.
            let web = set.backup.object?["data"]?.object, mine = try JSONDecoder().decode(JSONValue.self, from: file).object?["data"]?.object
            XCTAssertEqual(web?["entries"], mine?["entries"]); XCTAssertEqual(web?["goals"], mine?["goals"])
        }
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
    func testEveryIconExists() { for (name, symbol) in Look.symbols { XCTAssertNotNil(UIImage(systemName: symbol), "\(name): \(symbol)") } }
}
