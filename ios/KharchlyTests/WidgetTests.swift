import XCTest
@testable import Kharchly

/// What the widgets are told, and what comes back from them. And the spreadsheets.
@MainActor
final class WidgetTests: XCTestCase {
    private var root: URL!, usual: URL!
    override func setUp() async throws { root = URL.temporaryDirectory.appending(path: UUID().uuidString); usual = Shelf.folder; Shelf.folder = root.appending(path: "shelf") }
    override func tearDown() async throws { Shelf.folder = usual; try? FileManager.default.removeItem(at: root) }
    private func demo() throws -> AppData { try Backup.read(Data(contentsOf: URL(filePath: #filePath).deletingLastPathComponent().deletingLastPathComponent().appending(path: "tools/demo.json"))) }

    func testWidgetsShowWhatTheAppShows() throws {
        for set in ParityTests.fixture.sets.prefix(12) {
            let d = try Backup.read(JSONEncoder().encode(set.backup)), today = "2026-12-25"
            // As the app would be after opening today, and every day after.
            let g = Glance.make(d, today: today)
            for n in [0, 1, 6, 7, 13] {
                let day = Dates.add(today, days: n), caught = Bills.catchUp(d.recurring, today: day, now: 1), rules = d.recurring.map { r in caught.rules.first { $0.id == r.id } ?? r }, entries = d.entries + caught.entries
                let costs = Friends.costs(entries, Friends.paidBack(entries, d.flows)), budget = Budget.amount(d.settings.budgets, in: Dates.month(day))
                let s = Budget.safe(budget: budget ?? 0, entries: costs, rules: rules, today: day, holdBills: d.settings.holdBills), at = try XCTUnwrap(g.day(day))
                XCTAssertEqual([at.spent, at.held, at.daysLeft], [s.spent, s.held, s.daysLeft], day); XCTAssertEqual(at.budget, budget); if budget != nil { XCTAssertEqual(at.safe, s.perDay, day) }
            }
        }
        XCTAssertEqual([4, 5, 10, 11, 15, 16, 20, 21, 23, 0].map(Glance.part), [3, 0, 0, 1, 1, 2, 2, 3, 3, 3])
    }
    func testNothingIsShownThroughTheLock() throws {
        var d = try demo(); XCTAssertFalse(Glance.make(d, today: "2026-12-25").days.isEmpty)
        d.settings.lock = LockChoice(face: true); let g = Glance.make(d, today: "2026-12-25")
        XCTAssertTrue(g.hidden); XCTAssertTrue(g.days.isEmpty && g.bills.isEmpty); XCTAssertTrue(g.usual.joined().allSatisfy { $0.amount == 0 }, "the file itself holds no amounts")
        d.settings.openWidgets = true; XCTAssertFalse(Glance.make(d, today: "2026-12-25").hidden); XCTAssertFalse(try Backup.read(Backup.make(d)).settings.openWidgets, "stays on this iPhone")
    }
    func testATapInAWidgetArrivesOnce() async throws {
        let s = Store(file: root.appending(path: "k.json"), day: "2026-12-25"); s.open(); s.restore(try demo()); let before = s.data.entries.count, keeper = WidgetKeeper()
        for hidden in [false, true] {
            s.commit { $0.settings.lock = hidden ? LockChoice(face: true) : nil }
            keeper.start(s); Shelf.save(Glance.make(s.data, today: s.today)); let one = try XCTUnwrap(Shelf.load()?.usual.joined().first), was = s.data.entries.count
            XCTAssertNil(Shelf.add("no such thing")); let tap = try XCTUnwrap(Shelf.add(one.id)); XCTAssertEqual(Shelf.justAdded(Date())?.id, tap.id); XCTAssertNil(Shelf.justAdded(Date().addingTimeInterval(200)))
            if !hidden { let d = Dates.today(); if let now = Shelf.load()?.day(d), let then = Glance.make(s.data, today: s.today).day(d) { XCTAssertEqual(now.spent, then.spent + one.amount, "counted before the app opens") } }
            keeper.collect(); XCTAssertEqual(s.data.entries.count, was + 1); let e = try XCTUnwrap(s.data.entries.last); XCTAssertEqual(e.id, tap.id); XCTAssertGreaterThan(e.amount, 0); XCTAssertEqual(Memory.words(e.note), one.id)
            keeper.collect(); XCTAssertEqual(s.data.entries.count, was + 1, "never twice")
            for _ in 0..<50 where !Shelf.taps().isEmpty { try await Task.sleep(for: .milliseconds(20)) }; XCTAssertTrue(Shelf.taps().isEmpty)
            // Undo in the widget after the app has already added it.
            Shelf.takeBack(tap.id); XCTAssertEqual(Shelf.undone(), [tap.id]); keeper.collect(); XCTAssertEqual(s.data.entries.count, was)
            for _ in 0..<50 where !Shelf.undone().isEmpty { try await Task.sleep(for: .milliseconds(20)) }
            // And before.
            let second = try XCTUnwrap(Shelf.add(one.id)); Shelf.takeBack(second.id); XCTAssertTrue(Shelf.taps().isEmpty && Shelf.undone().isEmpty)
        }
        XCTAssertEqual(s.data.entries.count, before)
    }

    /// Nobody sees a widget while the app is open, so it's brought up to date on the way out.
    func testWidgetsCatchUpWhenTheAppIsLeft() async throws {
        let s = Store(file: root.appending(path: "l.json"), day: "2026-12-25"); s.open(); s.restore(try demo()); let keeper = WidgetKeeper()
        keeper.start(s); await keeper.update(); let before = try XCTUnwrap(Shelf.load()?.day("2026-12-25")).spent
        s.save(Entry(id: Store.newId(), amount: 123_00, categoryId: s.data.categories[0].id, note: "Late", mode: .cash, date: "2026-12-25", createdAt: Store.stamp(), time: "21:00"), replacing: nil)
        try XCTSkipUnless(UIApplication.shared.applicationState == .active); try await Task.sleep(for: .seconds(1)); XCTAssertEqual(Shelf.load()?.day("2026-12-25")?.spent, before, "not while the app is open")
        keeper.hurry(); for _ in 0..<100 where Shelf.load()?.day("2026-12-25")?.spent == before { try await Task.sleep(for: .milliseconds(20)) }
        XCTAssertEqual(Shelf.load()?.day("2026-12-25")?.spent, before + 123_00)
    }
    func testSpreadsheetsMatchTheWebApp() throws {
        struct Book: Decodable { var set: Int, span: String, size: Int, sha: String, file: String? }
        struct File: Decodable { var books: [Book], oddNotes: [String] }
        let f = try JSONDecoder().decode(File.self, from: Data(contentsOf: Bundle(for: ParityTests.self).url(forResource: "parity", withExtension: "json")!))
        let sets = ParityTests.fixture.sets, made = DateComponents(year: 2026, month: 12, day: 25, hour: 10, minute: 20, second: 30)
        for b in f.books {
            var d = try Backup.read(JSONEncoder().encode(sets[b.set == 8 ? 3 : b.set].backup))
            if b.set == 8 { for (i, n) in f.oddNotes.enumerated() { d.entries[i].note = n } }
            let mine = Excel.workbook(d, b.span, made: made)
            if let file = b.file.flatMap({ Data(base64Encoded: $0) }), file != mine {
                let at = zip(file, mine).enumerated().first { $0.element.0 != $0.element.1 }?.offset ?? min(file.count, mine.count)
                print("SEEN book: differs at \(at): web \(String(decoding: file.dropFirst(max(0, at - 60)).prefix(160), as: UTF8.self)) | here \(String(decoding: mine.dropFirst(max(0, at - 60)).prefix(160), as: UTF8.self))")
            }
            XCTAssertEqual(mine.count, b.size, "\(b.set) \(b.span)"); XCTAssertEqual(Vault.fingerprint(mine), b.sha, "\(b.set) \(b.span)")
        }
        XCTAssertEqual([0, 25, 26, 701, 702].map(Excel.column), ["A", "Z", "AA", "ZZ", "AAA"])
        let url = try Workbook(data: demo(), span: "2026").write(); XCTAssertEqual(url.lastPathComponent, "Kharchly 2026.xlsx"); XCTAssertGreaterThan(Receipts.size([url]), 1000)
    }
    func testHomeChoicesMoveWithABackup() throws {
        var s = Settings(); XCTAssertEqual(s.home, HomeRow.standard); XCTAssertEqual(s.hero, .safe); XCTAssertEqual(s.accent, .indigo); XCTAssertTrue(s.buzz)
        s["home"] = .array([.object(["id": .string("goals"), "on": .bool(true)]), .object(["id": .string("gone"), "on": .bool(true)]), .object(["id": .string("goals"), "on": .bool(false)]), .object(["id": .string("graph"), "on": .bool(false)])])
        XCTAssertEqual(s.home.map(\.id), [.goals, .graph, .due, .limits, .recent, .accounts, .friends]); XCTAssertEqual(s.home.map(\.on), [true, false, true, true, true, false, false])
        var d = AppData(); d.settings = s; d.settings.hero = .left; d.settings.accent = .teal; d.settings.text = .large; d.settings.hours = .h12
        let back = try Backup.read(Backup.make(d)).settings; XCTAssertEqual(back.home, s.home); XCTAssertEqual(back.hero, .left); XCTAssertEqual(back.accent, .teal); XCTAssertEqual(back.text, .auto, "suits this iPhone only")
        defer { Tone.shared.hours = .auto }
        Tone.shared.hours = .h12; XCTAssertEqual(["00:05", "09:30", "12:00", "23:59"].map(Clock.text), ["12:05 am", "9:30 am", "12:00 pm", "11:59 pm"]); Tone.shared.hours = .h24; XCTAssertEqual(Clock.text("23:59"), "23:59")
    }
}
