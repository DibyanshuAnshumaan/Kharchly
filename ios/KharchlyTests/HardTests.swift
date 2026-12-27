import XCTest
@testable import Kharchly

/// Trying to break it: damaged and made-up files, and what must never be written down.
@MainActor
final class HardTests: XCTestCase {
    /// The same "random" numbers every time, so a failure can be looked at again.
    private struct Dice { var seed: UInt64; mutating func roll(_ n: Int) -> Int { seed = seed &* 6364136223846793005 &+ 1442695040888963407; return Int((seed >> 33) % UInt64(max(1, n))) } }
    private var root: URL!
    override func setUp() async throws { root = URL.temporaryDirectory.appending(path: UUID().uuidString) }
    override func tearDown() async throws { try? FileManager.default.removeItem(at: root) }

    private static let odd: [JSONValue] = [.null, .bool(true), .int(0), .int(-1), .int(1), .int(31), .int(3650), .int(1_000_000_000_000), .int(Int.max), .int(Int.min), .number(1.5), .number(1e300), .string(""), .string("5"), .string("99:99"), .string("23:59"), .string("../../x"), .string("bill:b0:l:99-99-99"), .string("bill:b0:2026-99-99"), .string("bill:b0"), .string("1970-01-01"), .string("2199-12-31"), .string("2026-12-25"), .string("0000-00-00"), .string("cash"), .string("credit"), .string("days"), .string("year"), .string("week"), .string("<b>&\"'"), .string(String(repeating: "क्ष", count: 5000)), .string("\u{0}\u{FFFE}"), .array([]), .object([:])]
    /// Changes one value somewhere in the file.
    private func bend(_ v: JSONValue, _ d: inout Dice, _ depth: Int = 0) -> JSONValue {
        switch v {
        case .object(var o) where !o.isEmpty && (depth < 2 || d.roll(6) > 0): let k = o.keys.sorted()[d.roll(o.count)]; if d.roll(12) == 0 { o[k] = nil } else { o[k] = bend(o[k]!, &d, depth + 1) }; return .object(o)
        case .array(var a) where !a.isEmpty && (depth < 2 || d.roll(6) > 0): let i = d.roll(a.count); if d.roll(12) == 0 { a.append(a[i]) } else { a[i] = bend(a[i], &d, depth + 1) }; return .array(a)
        default: return Self.odd[d.roll(Self.odd.count)]
        }
    }
    /// Everything the screens ask for.
    private func use(_ d: AppData, _ name: String) throws {
        let s = Store(file: root.appending(path: "\(name).json"), day: "2026-12-25"); s.open(); s.restore(d)
        s.commit { $0.settings.reminders.on = true; $0.settings.reminders.before = 7 }
        let now = "2026-12", x = s.index
        for m in -2...2 {
            let month = Dates.shift(now, m)
            _ = x.entries(month); _ = Budget.limits(s.data.categories, x.costs(month), in: month); _ = Budget.compare(x.pair(month), month, today: s.today); _ = Budget.running(x.costs(month), month); _ = BillItem.all(month, s); _ = Insights.changes(x.pair(month), month, today: s.today); _ = Insights.slices(x.costs(month)); _ = Insights.byMode(x.costs(month))
        }
        for a in s.data.accounts { _ = x.balance(a.id); _ = x.activity(a.id); _ = x.card(a, today: s.today) }
        _ = x.activity("cash"); _ = x.balance("cash"); _ = x.first; _ = x.search("a 1"); _ = Memory.recall(x.past, typed: "c", date: s.today, time: "10:00"); _ = Reminder.plan(s.data, today: s.today, now: "10:00"); _ = Insights.monthly(s.costs, last: now)
        _ = Budget.safe(budget: 100, entries: x.costs(now), rules: s.data.recurring, today: s.today, holdBills: true); _ = Glance.make(s.data, today: s.today)
        for r in s.data.recurring { let t = Bills.target(r, on: s.today, s.data.entries); _ = Bills.pay(r, on: s.today, due: t.due); _ = Bills.nextOpen(Bills.skip(Bills.skip(r))); _ = Bills.status(r, s.data.entries, today: s.today); let a = Bills.next(r, after: s.today), b = Bills.next(r, after: a); _ = Bills.next(r, after: b) }
        for f in s.data.flows { _ = Dates.moment(f.date, f.time); _ = f.time.map(Clock.text) }
        for e in s.data.entries.prefix(5) { _ = Dates.moment(e.date, e.time); s.delete(e); s.notice?.undo?(); s.save(e, replacing: e, bill: s.data.recurring.first?.id) }
        for span in ["2026-12", "2026", "1970"] { _ = Excel.workbook(s.data, span, made: DateComponents(year: 2026, month: 12, day: 25)) }
        for g in s.data.goals { _ = g.percent }
        XCTAssertNoThrow(try Backup.read(Backup.make(s.data)), name)
    }
    func testMadeUpBackupsNeverBreakTheApp() throws {
        let demo = try JSONDecoder().decode(JSONValue.self, from: Data(contentsOf: URL(filePath: #filePath).deletingLastPathComponent().deletingLastPathComponent().appending(path: "tools/demo.json")))
        var taken = 0, slowest = 0.0
        for seed in 0..<500 {
            var d = Dice(seed: UInt64(seed) &* 7919 &+ 3), root = demo.object!, data = root["data"]!
            for _ in 0...(seed % 4 == 0 ? d.roll(4) : 0) { data = bend(data, &d) }
            root["data"] = data
            let file = try JSONEncoder().encode(JSONValue.object(root)), t = CFAbsoluteTimeGetCurrent()
            if let read = try? Backup.read(file) { taken += 1; try use(read, "s\(seed)") }
            let took = CFAbsoluteTimeGetCurrent() - t; slowest = max(slowest, took); XCTAssertLessThan(took, 6, "seed \(seed)")
        }
        print("SEEN made-up backups: \(taken) of 500 taken and used, the slowest \((slowest * 1000).rounded()) ms"); XCTAssertGreaterThan(taken, 60)
    }
    func testFilesThatWouldFreezeOrOverflowAreRefused() throws {
        func with(_ change: (inout AppData) -> Void) throws -> AppData { var d = AppData(); change(&d); return try Backup.read(Backup.make(d)) }
        func rule(_ unit: Repeat.Unit, _ every: Int, _ start: ISODate, _ id: String = "r") -> Recurring { Recurring(id: id, name: "x", amount: 100, categoryId: "food", mode: .upi, start: start, rhythm: Repeat(unit: unit, every: every), paused: false, createdAt: 1, auto: true) }
        XCTAssertThrowsError(try with { $0.recurring = [rule(.year, 3650, "2020-01-01")] }); XCTAssertThrowsError(try with { $0.recurring = (0..<50).map { rule(.days, 1, "1970-01-01", "r\($0)") } }); XCTAssertNoThrow(try with { $0.recurring = [rule(.year, 10, "2020-01-01"), rule(.days, 1, "2021-01-01", "b")] })
        let big = Entry(id: "a", amount: 1_000_000_000_000, categoryId: "food", note: "", mode: .upi, date: "2026-12-25", createdAt: 1, time: "10:00")
        XCTAssertThrowsError(try with { d in d.entries = (0..<9500).map { var e = big; e.id = "e\($0)"; return e } })
        // An expense whose name says it was added for a day that doesn't exist. Counting towards that day would never end.
        for end in ["l:99-99-99", "zzzz-zz-zz", "9999-12-31", ""] {
            let d = try with { d in d.recurring = [rule(.month, 1, "2026-01-31")]; var e = big; e.amount = 9; e.id = "bill:r:\(end)"; e.recurringId = "r"; d.entries = [e] }
            XCTAssertEqual(Bills.status(d.recurring[0], d.entries, today: "2026-12-25").state, .overdue); XCTAssertEqual(Bills.target(d.recurring[0], on: "2026-12-25", d.entries).due.count, 10); for m in ["2026-12", "2027-01"] { for b in Bills.inMonth(m, entries: d.entries, rules: d.recurring, today: "2026-12-25") { _ = Dates.day(b.date, today: "2026-12-25") } }
        }
        // What the web app puts right by itself.
        let d = try with { d in d.flows = [Flow(id: "f", amount: 5, from: nil, to: "cash", note: String(repeating: "x", count: 900), date: "2026-12-25", time: "5", createdAt: 1, personId: nil)]; var e = big; e.amount = 9; e.paidBy = "p"; e.shares = [Share(personId: "q", amount: 3)]; d.entries = [e] }
        XCTAssertNil(d.flows[0].time); XCTAssertEqual(d.flows[0].note.count, 200); XCTAssertEqual(d.entries[0].shares, [])
        XCTAssertEqual(Dates.clock(Dates.moment("2026-12-25", "7")), "12:00", "a time that isn't one doesn't stop the app")
        let huge = root.appending(path: "huge.json"); try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true); FileManager.default.createFile(atPath: huge.path, contents: nil); let h = try FileHandle(forWritingTo: huge); try h.truncate(atOffset: 70_000_000); try h.close(); XCTAssertThrowsError(try Backup.load(huge))
    }
    /// Counting to a date directly gives what counting from the start gave.
    func testJumpingAheadFindsTheSameDates() {
        var d = Dice(seed: 11)
        for _ in 0..<3000 {
            let unit: Repeat.Unit = [.days, .week, .month, .year][d.roll(4)], r = Recurring(id: "r", name: "x", amount: 1, categoryId: "", mode: .upi, start: Dates.add("1990-01-31", days: d.roll(13000)), rhythm: Repeat(unit: unit, every: 1 + d.roll(unit == .days ? 90 : 6)), paused: false, createdAt: 1, auto: true)
            let after = Dates.add(r.start, days: d.roll(9000) - 200), through = Dates.add(after, days: d.roll(500))
            var all: [ISODate] = [], n = 0; while true { let x = Bills.date(r, n); n += 1; all.append(x); if x > through { break } }
            XCTAssertEqual(Bills.between(r, after: after, through: through), all.filter { $0 > after && $0 <= through }, "\(r) \(after) \(through)"); XCTAssertEqual(Bills.next(r, after: through), all.last)
        }
    }

    /// Someone tapping about at random for a while. Undo has to give back exactly what was there, and nothing may be counted twice.
    func testTappingAboutAtRandom() async throws {
        var undone = 0, steps = 0
        for seed in 0..<120 {
            var d = Dice(seed: UInt64(seed) &* 104729 &+ 17); let file = root.appending(path: "m\(seed).json"), s = Store(file: file, day: "2026-12-25"); s.open()
            func day() -> ISODate { Dates.add("2026-12-25", days: -d.roll(45)) }
            func time() -> String { "\(10 + d.roll(14)):\(10 + d.roll(50))" }
            func one<T>(_ list: [T]) -> T? { list.isEmpty ? nil : list[d.roll(list.count)] }
            func made() -> Entry {
                let mode = Mode.allCases[d.roll(5)], can = s.data.accounts(for: mode), people = s.data.people.filter { !$0.archived }
                var e = Entry(id: Store.newId(), amount: 100 + d.roll(90000), categoryId: one(s.data.activeCategories)?.id ?? "food", note: ["Chai", "Rent", "Wi-Fi", "", "Metro"][d.roll(5)], mode: mode, accountId: one(can)?.id, date: day(), createdAt: Store.stamp() + steps, time: time())
                if let p = one(people), d.roll(4) == 0 { if d.roll(2) == 0 { e.shares = Friends.shares(e.amount, .init(me: true, people: [.init(id: p.id, fixed: nil)])) ?? [] } else { e.paidBy = p.id } }
                return e
            }
            for _ in 0..<45 {
                steps += 1; let before = s.data; s.notice = nil; var undoes = true
                switch d.roll(18) {
                case 0, 1, 2: s.save(made(), replacing: nil, quick: true)
                case 3: s.save(made(), replacing: nil); undoes = false
                case 4: if let e = one(s.data.entries) { var n = made(); n.id = e.id; n.createdAt = e.createdAt; s.save(n, replacing: e, bill: one([nil, e.link?.ruleId, one(s.data.recurring)?.id])!) }; undoes = false
                case 5, 6: if let e = one(s.data.entries) { s.delete(e) }
                case 7: s.save(Recurring(id: Store.newId(), name: ["Rent", "Wi-Fi", "Music"][d.roll(3)], amount: 1000 + d.roll(90000), categoryId: "rent", mode: .upi, start: day(), rhythm: Repeat(unit: [.month, .week, .days][d.roll(3)], every: 1 + d.roll(28)), paused: false, createdAt: steps, auto: d.roll(2) == 0)); undoes = false
                case 8, 9: if let r = one(s.data.recurring.filter { !$0.paused }) { s.markPaid(r) }
                case 10: if let r = one(s.data.recurring.filter { !$0.paused }) { s.skip(r) }
                case 11: if let r = one(s.data.recurring) { s.delete(r) }
                case 12: s.save(Account(id: Store.newId(), name: "A\(steps)", kind: AccountKind.allCases[d.roll(5)], order: 0, archived: false), replacing: nil, balance: d.roll(2) == 0 ? nil : d.roll(100000)); undoes = false
                case 13: if let a = one(s.data.activeAccounts) { s.remove(a) }
                case 14: s.save(Person(id: Store.newId(), name: "P\(steps)", createdAt: steps, archived: false)); undoes = false
                case 15: if let p = one(s.data.people.filter { !$0.archived }) { if d.roll(2) == 0 { s.remove(p) } else { s.save(Flow(id: Store.newId(), amount: 1 + d.roll(9000), from: nil, to: "cash", note: "", date: day(), time: time(), createdAt: Store.stamp(), personId: p.id), replacing: nil); undoes = false } }
                case 16: if let f = one(s.data.flows) { s.delete(f) }
                default: let g = Goal(id: Store.newId(), name: "G", target: 100, icon: "star", color: "blue", createdAt: steps, moves: []); if d.roll(2) == 0 { s.save(g); undoes = false } else if let old = one(s.data.goals) { s.delete(old) }
                }
                if undoes, s.data != before, s.notice?.button == "Undo", let undo = s.notice?.undo, d.roll(3) > 0 {
                    // The order of a list may change, but not what is in it.
                    func bag(_ x: AppData) -> [String] { x.entries.map { "\($0)" }.sorted() + x.recurring.map { "\($0)" }.sorted() + x.flows.map { "\($0)" }.sorted() + x.accounts.map { "\($0)" }.sorted() + x.people.map { "\($0)" }.sorted() + x.goals.map { "\($0)" }.sorted() }
                    let what = s.notice?.text ?? ""; undo(); undone += 1; let was = bag(before), now = bag(s.data)
                    XCTAssertEqual(was, now, "seed \(seed), after “\(what)”"); if was != now { print("SEEN undo: seed \(seed) “\(what)” lost \(was.filter { !now.contains($0) }.prefix(2)) gained \(now.filter { !was.contains($0) }.prefix(2))"); return }
                }
                for ids in [s.data.entries.map(\.id), s.data.recurring.map(\.id), s.data.accounts.map(\.id), s.data.flows.map(\.id)] { XCTAssertEqual(Set(ids).count, ids.count) }
                for r in s.data.recurring { let due = s.data.entries.compactMap { e in e.link?.ruleId == r.id ? e.link?.due : e.id.hasPrefix("bill:\(r.id):") ? String(e.id.suffix(10)) : nil }; if r.rhythm.unit != .days, Set(due).count != due.count { XCTFail("seed \(seed): \(r.name) counted twice for one date: \(due.sorted())"); return } }
                XCTAssertEqual(s.costs.total, s.data.entries.total - s.paidBack.values.reduce(0, +)); XCTAssertTrue(s.costs.allSatisfy { $0.amount >= 0 })
            }
            await s.settle(); let again = Store(file: file, day: "2026-12-25"); again.open(); XCTAssertEqual(again.data, s.data, "seed \(seed)"); XCTAssertNoThrow(try Backup.read(Backup.make(s.data)))
        }
        print("SEEN at random: \(steps) steps, \(undone) undone")
    }
    func testTheRecoveryCodeIsNotInTheFile() async throws {
        let file = root.appending(path: "k.json"), s = Store(file: file, day: "2026-12-25"), code = Vault.newCode(); s.open()
        let works = Safe(account: "try").keep("x"); _ = Safe(account: "try").keep(nil); print("SEEN keychain: \(works ? "works" : "not in this build")")
        s.commit { $0.settings.cloud = CloudPlan(code: code, every: 7, since: 1); $0.settings.lock = LockChoice(face: true) }; await s.settle()
        let text = try String(contentsOf: file, encoding: .utf8)
        // Without a keychain, as in an unsigned build, the code has to stay in the file, or it would be lost.
        XCTAssertEqual(text.contains(code), !works)
        let again = Store(file: file, day: "2026-12-25"); again.open(); XCTAssertEqual(again.data.settings.cloud?.code, code); XCTAssertEqual(again.data, s.data)
        again.commit { $0.settings.cloud?.every = 1 }; await again.settle(); let third = Store(file: file, day: "2026-12-25"); third.open(); XCTAssertEqual(third.data.settings.cloud, CloudPlan(code: code, every: 1, since: 1))
        for kept in [try Backup.make(s.data), try Backup.forCloud(s.data, every: 7)] { XCTAssertNil(kept.range(of: Data(code.utf8))); XCTAssertNil(kept.range(of: Data("\"face\"".utf8))) }
        guard works else { return }
        // A new iPhone set up from an old one's copy has the file but not the code.
        XCTAssertTrue(Safe(account: file.path).keep(nil)); let new = Store(file: file, day: "2026-12-25"); new.open(); XCTAssertNil(new.data.settings.cloud); XCTAssertTrue(new.data.settings.needsCode)
        new.commit { $0.settings.cloud = CloudPlan(code: code, every: 7, since: 1) }; XCTAssertFalse(new.data.settings.needsCode)
        // A file from version 0.3.1, with the code inside, is cleaned the first time it's opened.
        new.commit { $0.settings.cloud = nil }; await new.settle(); var old = new.data; old.settings.cloud = CloudPlan(code: code, every: 7, since: 1); try JSONEncoder().encode(old).write(to: file)
        let up = Store(file: file, day: "2026-12-25"); up.open(); await up.settle(); XCTAssertEqual(up.data.settings.cloud?.code, code); XCTAssertFalse(try String(contentsOf: file, encoding: .utf8).contains(code))
        up.eraseAll(); XCTAssertNil(Safe(account: file.path).read(), "gone with everything else")
    }
    func testEraseLeavesNothingBehind() async throws {
        let before = Shelf.folder; Shelf.folder = root.appending(path: "shelf"); defer { Shelf.folder = before }
        let files = FileManager.default, file = root.appending(path: "home/kharchly.json")
        try files.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true); try Data("Secret Chai, and damaged".utf8).write(to: file)
        let s = Store(file: file, day: "2026-12-25"); s.open(); XCTAssertEqual(s.status, .broken); s.startAgain(); XCTAssertEqual(s.status, .ready)
        for n in 0..<4 { s.save(Entry(id: "e\(n)", amount: 1500, categoryId: "food", note: "Secret Chai", mode: .upi, date: "2026-12-2\(n)", createdAt: n, time: "08:30"), replacing: nil) }
        Shelf.save(Glance.make(s.data, today: s.today)); let usual = try XCTUnwrap(Shelf.load()?.usual.first?.first); XCTAssertNotNil(Shelf.add(usual.id)); XCTAssertEqual(Shelf.taps().count, 1)
        let sheet = try Workbook(data: s.data, span: "2026").write(); await s.settle()
        func left() -> [String] {
            var out: [String] = []
            for place in [root!, Workbook.folder] { for case let url as URL in files.enumerator(at: place, includingPropertiesForKeys: nil) ?? .init() { if let d = try? Data(contentsOf: url), d.range(of: Data("Secret Chai".utf8)) != nil, url.lastPathComponent != "glance.json" { out.append(url.lastPathComponent) } } }
            return out
        }
        XCTAssertGreaterThanOrEqual(left().count, 4, "the data, the damaged file, and two from the widget: \(left())"); XCTAssertTrue(files.fileExists(atPath: sheet.path))
        s.eraseAll(); await s.settle()
        XCTAssertEqual(left(), []); XCTAssertFalse(files.fileExists(atPath: sheet.path)); XCTAssertEqual(Shelf.taps(), []); XCTAssertNil(Shelf.justAdded(Date()))
    }
    func testMovementsMayUseTheWholeScreenRate() { XCTAssertEqual(Bundle.main.object(forInfoDictionaryKey: "CADisableMinimumFrameDurationOnPhone") as? Bool, true) }
    func testApplesPrivacyListIsInTheApp() throws {
        let list = try XCTUnwrap(Bundle.main.url(forResource: "PrivacyInfo", withExtension: "xcprivacy")), d = try XCTUnwrap(NSDictionary(contentsOf: list))
        XCTAssertEqual(d["NSPrivacyTracking"] as? Bool, false); XCTAssertEqual((d["NSPrivacyAccessedAPITypes"] as? [Any])?.count, 1)
    }
    func testRemindersKeepAmountsBehindTheLock() {
        let s = Store(file: root.appending(path: "r.json"), day: "2026-12-25"); s.open()
        s.save(Recurring(id: "w", name: "Wi-Fi", amount: 79900, categoryId: "rent", mode: .upi, start: "2026-12-30", rhythm: Repeat(unit: .month, every: 1), paused: false, createdAt: 1, auto: false)); s.commit { $0.settings.reminders.on = true; $0.settings.lock = LockChoice(face: true) }
        func words() -> [String] { Reminder.plan(s.data, today: s.today, now: "10:00").map(\.body) }
        XCTAssertEqual(words().first, "Due tomorrow"); XCTAssertFalse(words().contains { $0.contains("₹") }); s.commit { $0.settings.openWidgets = true }; XCTAssertEqual(words().first, "₹799 due tomorrow")
    }
}
