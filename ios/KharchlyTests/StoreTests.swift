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
    func testTheNextExpenseStartsLikeTheLast() {
        let s = make(); var e = expense(100, "a"); e.mode = .card; e.accountId = "b1"
        s.save(e, replacing: nil); XCTAssertEqual(s.data.settings.lastMode, .card); XCTAssertEqual(s.data.settings.lastAccount(.card), "b1")
        var q = expense(100, "b"); q.mode = .cash; s.save(q, replacing: nil, quick: true); XCTAssertEqual(s.data.settings.lastMode, .card)
    }
}
