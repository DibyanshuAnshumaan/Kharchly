import SwiftUI
import UserNotifications
import XCTest
@testable import Kharchly

@MainActor
final class StoreTests: XCTestCase {
    private var file: URL!
    override func setUp() async throws { file = URL.temporaryDirectory.appending(path: "\(UUID().uuidString)/kharchly.json") }
    private func make(day: ISODate = "2026-12-25") -> Store { let s = Store(file: file, day: day); s.open(); return s }
    private func expense(_ amount: Paise, _ note: String, category: String = "food") -> Entry { Entry(id: Store.newId(), amount: amount, categoryId: category, note: note, mode: .upi, date: "2026-12-25", createdAt: Store.stamp(), time: "10:00") }
    /// Saving happens just behind the screen, so give it a moment.
    private func saved(_ store: Store, _ check: (AppData) -> Bool) async throws {
        for _ in 0..<100 {
            await store.settle()
            if let d = try? JSONDecoder().decode(AppData.self, from: Data(contentsOf: file)), check(d) { return }
            try await Task.sleep(for: .milliseconds(20))
        }
        XCTFail("was never written")
    }

    func testAnExpenseIsStillThereAfterReopening() async throws {
        let a = make(), e = expense(4550, "Chai")
        a.save(e, replacing: nil)
        for i in 0..<30 { a.save(expense(100 + i, "x\(i)"), replacing: nil) } // quick changes must not overtake each other
        let whole = a.data
        try await saved(a) { $0 == whole }
        let b = make()
        XCTAssertEqual(b.data, whole); XCTAssertTrue(b.data.entries.contains(e))
    }
    func testDeleteAndUndo() {
        let s = make(), e = expense(4550, "Chai")
        s.save(e, replacing: nil); let with = s.data
        s.delete(e); XCTAssertTrue(s.data.entries.isEmpty)
        s.notice?.undo?(); XCTAssertEqual(s.data, with)
    }
    func testBillsAreAddedOnceAndADeletedOneStaysDeleted() {
        let s = make()
        s.commit { $0.put(Recurring(id: "b", name: "Wi-Fi", amount: 79900, categoryId: "rent", mode: .upi, start: "2026-10-31", rhythm: Repeat(unit: .month, every: 1), paused: false, createdAt: 1, auto: true)) }
        s.refresh(); XCTAssertEqual(s.data.entries.map(\.date), ["2026-10-31", "2026-11-30"])
        s.refresh(); XCTAssertEqual(s.data.entries.count, 2)
        s.delete(s.data.entries[0]); s.refresh(); XCTAssertEqual(s.data.entries.count, 1)
    }
    func testAFileThatCantBeReadIsNeverWrittenOver() throws {
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data("{ broken".utf8).write(to: file)
        let s = make(); XCTAssertEqual(s.status, .broken)
        XCTAssertEqual(try String(contentsOf: file, encoding: .utf8), "{ broken")
        s.startAgain(); XCTAssertEqual(s.status, .ready)
        let kept = try FileManager.default.contentsOfDirectory(atPath: file.deletingLastPathComponent().path).filter { $0.contains("unreadable") }
        XCTAssertEqual(kept.count, 1)
    }
    private func bill(_ id: String, _ name: String, _ amount: Paise, _ start: ISODate, auto: Bool = false, _ rhythm: Repeat = Repeat(unit: .month, every: 1)) -> Recurring { Recurring(id: id, name: name, amount: amount, categoryId: "rent", mode: .upi, start: start, rhythm: rhythm, paused: false, createdAt: 1, auto: auto) }
    func testPayingABillAndTakingItBack() {
        let s = make(), wifi = bill("w", "Wi-Fi", 79900, "2026-12-20")
        s.save(wifi); let before = s.data
        s.markPaid(wifi)
        XCTAssertEqual(s.data.entries.map(\.note), ["Wi-Fi"]); XCTAssertEqual(s.notice?.text, "Wi-Fi is marked paid, next due 20 Jan"); XCTAssertEqual(Bills.nextOpen(s.data.recurring[0]), "2027-01-20")
        s.notice?.undo?(); XCTAssertEqual(s.data, before)
        // Another amount offers to change the bill, and deleting the payment opens it again.
        var e = expense(89900, "Wi-Fi"); e.categoryId = "rent"; s.save(e, replacing: nil, bill: "w")
        XCTAssertEqual(s.notice?.button, "Set bill to ₹899"); s.notice?.undo?(); XCTAssertEqual(s.data.recurring[0].amount, 89900)
        s.delete(s.data.entries[0]); XCTAssertEqual(s.notice?.text, "Expense deleted. Wi-Fi is due 20 Dec again")
        s.notice?.undo?(); XCTAssertEqual(Bills.nextOpen(s.data.recurring[0]), "2027-01-20"); XCTAssertEqual(s.data.entries.count, 1)
        s.skip(s.data.recurring[0]); XCTAssertEqual(Bills.nextOpen(s.data.recurring[0]), "2027-02-20"); s.notice?.undo?(); XCTAssertEqual(Bills.nextOpen(s.data.recurring[0]), "2027-01-20")
    }
    func testAccountsKeepCount() {
        let s = make()
        s.save(Account(id: "b", name: "Bank", kind: .savings, order: 0, archived: false), replacing: nil, balance: 100000)
        s.save(Account(id: "c", name: "Card", kind: .credit, order: 0, archived: false, card: CardInfo(limit: 500000, statementDay: 13, dueDay: 31)), replacing: nil, balance: -20000)
        XCTAssertEqual(s.data.accounts.map(\.order), [0, 1]); XCTAssertEqual(Balance.of("b", s.data), 100000); XCTAssertEqual(Balance.of("c", s.data), -20000)
        s.save(Flow(id: "f", amount: 5000, from: "b", to: "c", note: "", date: "2026-12-26", time: "00:01", createdAt: Store.stamp(), personId: nil), replacing: nil)
        XCTAssertEqual(s.notice?.text, "Moved ₹50 to Card"); XCTAssertEqual(Balance.of("b", s.data), 95000); XCTAssertEqual(Balance.of("c", s.data), -15000)
        // Renaming keeps the balance. Becoming a card starts afresh.
        var b = s.data.accounts[0]; b.name = "Main"; s.save(b, replacing: s.data.accounts[0], balance: nil); XCTAssertEqual(Balance.of("b", s.data), 95000)
        var e = expense(100, "early"); e.accountId = "b"; e.date = "2026-12-01"; s.save(e, replacing: nil)
        XCTAssertEqual(s.notice?.text, "Added ₹1. Main stays as it is, because you entered its amount after this"); XCTAssertEqual(Balance.of("b", s.data), 95000)
        s.remove(b); XCTAssertTrue(s.data.accounts[0].archived); s.notice?.undo?(); XCTAssertFalse(s.data.accounts[0].archived)
        s.setBalance("cash", 700); XCTAssertEqual(Balance.of("cash", s.data), 700); s.setBalance("cash", nil); XCTAssertNil(Balance.of("cash", s.data))
        let loose = Entry(id: "l", amount: 900, categoryId: "food", note: "", mode: .credit, date: "2026-12-26", createdAt: Store.stamp(), time: "10:00")
        s.save(loose, replacing: nil); s.put([loose], on: s.data.accounts[1]); XCTAssertEqual(Balance.of("c", s.data), -15900); s.notice?.undo?(); XCTAssertEqual(Balance.of("c", s.data), -15000)
    }
    func testRemindersAreForTheRightDays() {
        let s = make()
        s.save(bill("w", "Wi-Fi", 79900, "2026-12-30")); s.save(bill("r", "Rent", 800000, "2026-12-26", auto: true)); s.save(bill("p", "Old", 100, "2026-12-26", Repeat(unit: .year, every: 1)))
        var paused = bill("x", "Paused", 100, "2026-12-27"); paused.paused = true; s.save(paused)
        s.save(Account(id: "c", name: "Card", kind: .credit, order: 0, archived: false, card: CardInfo(limit: nil, statementDay: 13, dueDay: 31)), replacing: nil, balance: -20000)
        func plan(_ now: String = "12:00") -> [String] { Reminder.plan(s.data, today: "2026-12-25", now: now).filter { $0.day < "2027-01-02" }.map { "\($0.day) \($0.title): \($0.body)" } }
        XCTAssertEqual(plan(), [], "off until turned on")
        s.commit { $0.settings.reminders.on = true }
        XCTAssertEqual(plan(), [
            "2026-12-26 Rent: ₹8,000 due today", "2026-12-26 Old: ₹1 due today", "2026-12-27 Old: ₹1 was due yesterday. Mark it paid if you've paid it.",
            "2026-12-29 Wi-Fi: ₹799 due tomorrow", "2026-12-30 Wi-Fi: ₹799 due today", "2026-12-30 Card bill: Due tomorrow", "2026-12-31 Wi-Fi: ₹799 was due yesterday. Mark it paid if you've paid it.", "2026-12-31 Card bill: Due today",
        ])
        XCTAssertEqual(plan("08:00").count, 10, "today's nine o'clock is still ahead")
        s.markPaid(s.data.recurring[0]); XCTAssertFalse(plan().contains { $0.contains("Wi-Fi") })
        s.commit { $0.settings.reminders.before = 3 }; XCTAssertTrue(plan().contains("2026-12-28 Card bill: Due on Thu 31 Dec, in 3 days"), "\(plan())")
        let r = Reminder(id: "a", day: "2031-03-09", time: "09:05", title: "", body: "", due: "2031-03-09"), at = (Notifier.trigger(r) as? UNCalendarNotificationTrigger)?.nextTriggerDate()
        XCTAssertEqual(at.map { Dates.today($0) + " " + Dates.clock($0) }, "2031-03-09 09:05")
        XCTAssertEqual(try? Backup.read(Backup.make(s.data)).settings.reminders, ReminderChoice(), "reminders stay on this iPhone")
        for i in 0..<40 { s.save(bill("n\(i)", "Bill \(i)", 100, "2026-12-28", Repeat(unit: .days, every: 7))) }
        XCTAssertEqual(Reminder.plan(s.data, today: "2026-12-25", now: "12:00").count, Reminder.most)
    }
    func testFriendsGoalsAndCategories() {
        let s = make(), riya = Person(id: "p", name: "Riya", createdAt: 1, archived: false), other = Person(id: "q", name: "Unused", createdAt: 2, archived: false)
        var e = expense(90000, "Pizza"); e.shares = [Share(personId: "p", amount: 30000)]; let mode = s.data.settings.lastMode
        s.save(e, replacing: nil, friends: [riya, other]); XCTAssertEqual(s.data.people, [riya], "only friends who are in it"); XCTAssertEqual(s.standing(with: "p"), 30000)
        var by = expense(10000, "Cab"); by.paidBy = "p"; by.mode = .cash; s.save(by, replacing: nil); XCTAssertEqual(s.standing(with: "p"), 20000); XCTAssertEqual(s.data.settings.lastMode, mode, "their way of paying isn't yours")
        func back(_ amount: Paise) -> Flow { Flow(id: Store.newId(), amount: amount, from: nil, to: "cash", note: "", date: "2026-12-25", time: "11:00", createdAt: Store.stamp(), personId: "p") }
        s.save(back(5000), replacing: nil); XCTAssertEqual(s.notice?.text, "Riya still owes you ₹150"); s.save(back(15000), replacing: nil); XCTAssertEqual(s.notice?.text, "You and Riya are settled up")
        XCTAssertEqual(s.costs.first { $0.id == e.id }?.amount, 60000)
        s.remove(riya); XCTAssertEqual(s.data.people.first?.archived, true); s.notice?.undo?(); XCTAssertEqual(s.data.people, [riya]); s.save(other); s.remove(other); XCTAssertEqual(s.data.people, [riya])

        var g = Goal(id: "g", name: "Laptop", target: 100000, icon: "laptop", color: "blue", createdAt: 1, moves: []); s.save(g)
        g.moves = [s.move(99999)]; s.save(g); XCTAssertEqual(s.data.goals[0].percent, 99); g.moves.append(s.move(1)); s.save(g); XCTAssertTrue(s.data.goals[0].reached); XCTAssertEqual(s.data.goals[0].percent, 100)
        s.delete(g); XCTAssertTrue(s.data.goals.isEmpty); s.notice?.undo?(); XCTAssertEqual(s.data.goals, [g]); XCTAssertEqual(try? Backup.read(Backup.make(s.data)).goals, [g])

        let new = Category(id: "n", name: "Gym", icon: "barbell", color: "red", order: 0, archived: false, limits: []); s.save(new); XCTAssertEqual(s.data.activeCategories.last?.id, "n")
        s.order([s.data.activeCategories.last!] + s.data.activeCategories.dropLast()); XCTAssertEqual(s.data.activeCategories.first?.id, "n")
        s.remove(s.data.category("n")); XCTAssertFalse(s.data.categories.contains { $0.id == "n" }); s.remove(s.data.category("food")); XCTAssertEqual(s.data.categories.first { $0.id == "food" }?.archived, true)
        s.eraseAll(); XCTAssertEqual(s.data, AppData()); XCTAssertFalse(s.data.settings.onboarded)
    }
    func testCardThemes() {
        let s = make(); for (i, n) in ["A", "B", "C", "D"].enumerated() { s.save(Account(id: n, name: n, kind: .credit, order: i, archived: false), replacing: nil, balance: nil) }
        XCTAssertEqual(s.data.accounts.map { CardLook.of($0, s).id }, ["midnight", "lagoon", "plum", "midnight"], "given out in turn")
        var b = s.data.accounts[1]; b.card = CardInfo(look: "ocean"); s.save(b, replacing: s.data.accounts[1], balance: nil); XCTAssertEqual(CardLook.of(s.data.accounts[1], s).id, "ocean")
        XCTAssertEqual(try? Backup.read(Backup.make(s.data)).accounts[1].card?.look, "ocean"); b.card?.look = "gone"; XCTAssertEqual(CardLook.of(b, s).id, "lagoon"); XCTAssertEqual(Set(CardLook.all.map(\.id)).count, CardLook.all.count)
    }
    func testItStaysQuick() {
        let notes = ["Chai", "Metro", "Lunch", "Auto-rickshaw", "Phone recharge", "Groceries", "Samosa", "Café"]
        let many = (0..<3000).map { i in Entry(id: "e\(i)", amount: 1000 + i % 90, categoryId: "food", note: notes[i % 8], mode: .upi, date: Dates.add("2026-12-25", days: -(i / 6)), createdAt: i, time: "\(10 + i % 13):\(10 + i % 50)") }
        func took(_ what: String, _ work: () -> Void) { let t = CFAbsoluteTimeGetCurrent(); work(); print("SEEN speed: \(what) \(((CFAbsoluteTimeGetCurrent() - t) * 100_000).rounded() / 100) ms") }
        took("looking up past expenses among 3000") { _ = Memory.recall(many, typed: "", date: "2026-12-25", time: "17:00") }
        took("300 times written out") { for e in many.prefix(300) { _ = Clock.text(e.time!) } }
        took("3000 dates read") { for e in many { _ = Dates.parts(e.date) } }
        took("a month for Insights") { _ = Insights.changes(many, "2026-12", today: "2026-12-25"); _ = Insights.monthly(many, last: "2026-12") }
    }
    /// Five years of use: how long opening, saving and drawing take. Read in the Release build, which is what the iPhone gets.
    func testSpeedWithFiveYearsOfUse() async throws {
        let demo = try Backup.read(Data(contentsOf: URL(filePath: #filePath).deletingLastPathComponent().deletingLastPathComponent().appending(path: "tools/demo.json"))), s = make()
        var big = demo; let notes = demo.entries.map(\.note), cats = demo.categories.map(\.id)
        big.entries += (0..<5000).map { i in Entry(id: "e\(i)", amount: 1000 + i * 37 % 90000, categoryId: cats[i % cats.count], note: notes[i % notes.count], mode: i % 9 == 0 ? .credit : .upi, accountId: i % 9 == 0 ? "c1" : nil, date: Dates.add("2026-12-24", days: -(i * 365 / 1000)), createdAt: i, time: "\(10 + i % 13):\(10 + i % 50)", shares: i % 40 == 0 ? [Share(personId: demo.people[0].id, amount: 300)] : []) }
        s.restore(big); await s.settle()
        func took(_ what: String, _ times: Int = 5, _ work: () -> Void) { var best = Double.infinity, first = 0.0; for n in 0..<times { let t = CFAbsoluteTimeGetCurrent(); work(); let ms = (CFAbsoluteTimeGetCurrent() - t) * 1000; best = min(best, ms); if n == 0 { first = ms } }; print("SEEN speed: \(what) first \((first * 100).rounded() / 100) ms, then \((best * 100).rounded() / 100) ms") }
        let file = file!; print("SEEN speed: \(s.data.entries.count) expenses, \(Receipts.size([file]) / 1024) KB")
        took("opening the app's file") { let x = Store(file: file, day: "2026-12-25"); x.open() }
        var n = 0; took("adding an expense") { n += 1; s.save(self.expense(100 + n, "new"), replacing: nil) }
        took("changing a setting") { s.commit { $0.settings.holdBills.toggle() } }
        took("everything for the widgets", 3) { _ = Glance.make(s.data, today: s.today) }
        took("the file written out", 3) { _ = try? JSONEncoder().encode(s.data) }
        took("reminders") { _ = Reminder.plan(s.data, today: s.today, now: "10:00") }
        took("a year in Excel", 2) { _ = Excel.workbook(s.data, "2026", made: DateComponents()) }
        took("the first search") { s.commit { $0.settings.holdBills.toggle() }; _ = s.index.search("chai") }
        took("the next letter") { _ = s.index.search("chai m") }
        await s.settle()
        // Whole screens, laid out and drawn in a window.
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first), router = Router(), gate = Gate(s), keeper = CloudKeeper(s)
        func draw(_ what: String, _ view: some View) {
            took(what, 4) { s.commit { $0.settings.holdBills.toggle() }
                let w = UIWindow(windowScene: scene); w.frame = CGRect(x: 0, y: 0, width: 402, height: 874); w.rootViewController = UIHostingController(rootView: view.environment(s).environment(router).environment(gate).environment(keeper)); w.isHidden = false
                w.layoutIfNeeded(); CATransaction.flush(); RunLoop.main.run(until: Date()); w.layoutIfNeeded(); CATransaction.flush(); w.isHidden = true
            }
        }
        draw("an empty page", Text("a")); draw("the graph", SpendChart(entries: s.index.pair("2026-12"), month: "2026-12", today: s.today) {}); draw("the number pad", Keypad(typed: Typed())); draw("the categories", CategoryPicker(chosen: "") { _ in }); draw("one expense", EntryRow(entry: s.data.entries[0])); draw("the menus", HStack { WhenPill(when: Date(), hasTime: true, picked: .constant(nil)); PayPill(mode: .constant(.upi), account: .constant(nil)) })
        // What Quick Add is made of.
        let bare = Text("a").navigationTitle("A").navigationBarTitleDisplayMode(.inline)
        draw("a page with a title", NavigationStack { bare })
        draw("and Cancel", NavigationStack { bare.toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel", systemImage: "xmark") {} } } })
        draw("and the camera menu", NavigationStack { bare.toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel", systemImage: "xmark") {} }; ToolbarItem(placement: .primaryAction) { PictureMenu(full: false, source: .constant(nil)) } } })
        draw("taking pictures", Text("a").modifier(PictureTaker(source: .constant(nil), busy: .constant(false), room: 3) { _, _ in }))
        draw("a glass button", MainButton(title: "Save") {}); Tone.shared.effects = .light; draw("a plain button", MainButton(title: "Save") {}); Tone.shared.effects = .auto
        draw("a text field", TextField("Note", text: .constant(""))); draw("the amount", AmountText(raw: "123")); draw("the date", WhenPill(when: Date(), hasTime: true, picked: .constant(nil))); draw("paid with", PayPill(mode: .constant(.upi), account: .constant(nil)))
        draw("a list", List { Text("a") }); draw("a list of 20 expenses", List { ForEach(s.data.entries.prefix(20)) { EntryRow(entry: $0) } }); draw("20 expenses", VStack { ForEach(s.data.entries.prefix(20)) { EntryRow(entry: $0) } }); draw("20 icons", VStack { ForEach(0..<20) { _ in SymbolBadge(symbol: "house") } }); draw("20 lines of text", VStack { ForEach(0..<20) { Text("Lunch \($0)") } })
        draw("the month's calendar", MonthGrid(month: "2026-12", today: s.today, items: BillItem.all("2026-12", s), day: .constant(nil)))
        draw("Home", HomeView()); draw("History", HistoryView()); draw("Bills", BillsView()); draw("Money", MoneyView()); draw("Insights", InsightsView()); draw("Quick Add", ExpenseView()); draw("Settings", SettingsView())
    }
    func testEffectsFollowTheIPhone() throws {
        let s = make(), tone = Tone.shared, was = tone.strained; defer { tone.strained = was; tone.effects = .auto }
        for (choice, strained, light) in [(Effects.auto, false, false), (.auto, true, true), (.full, true, false), (.full, false, false), (.light, false, true), (.light, true, true)] {
            s.commit { $0.settings.effects = choice }; tone.strained = strained
            XCTAssertEqual(tone.effects, choice); XCTAssertEqual(tone.light, light, "\(choice), \(strained)")
        }
        XCTAssertEqual(try Backup.read(Backup.make(s.data)).settings.effects, .auto, "stays on this iPhone")
    }
    /// The outermost view only hears of what it needs, or everything is drawn again for every change.
    func testAnExpenseLeavesTheFrameAlone() {
        let s = make(); nonisolated(unsafe) var told = 0
        withObservationTracking { _ = s.frame } onChange: { told += 1 }
        s.save(expense(100, "a"), replacing: nil); s.commit { $0.settings.holdBills.toggle() }; XCTAssertEqual(told, 0)
        s.commit { $0.settings.theme = "dark" }; XCTAssertEqual(told, 1); XCTAssertEqual(s.frame.theme, "dark")
        let typed = Typed(); typed.start(12_50); XCTAssertEqual(typed.raw, "12.50"); XCTAssertTrue(typed.fresh); XCTAssertEqual(typed.amount, 12_50); typed.start(0); XCTAssertEqual(typed.raw, ""); XCTAssertFalse(typed.fresh)
    }
    func testTheNextExpenseStartsLikeTheLast() {
        let s = make(); var e = expense(100, "a"); e.mode = .card; e.accountId = "b1"
        s.save(e, replacing: nil); XCTAssertEqual(s.data.settings.lastMode, .card); XCTAssertEqual(s.data.settings.lastAccount(.card), "b1")
        var q = expense(100, "b"); q.mode = .cash; s.save(q, replacing: nil, quick: true); XCTAssertEqual(s.data.settings.lastMode, .card)
    }
}
