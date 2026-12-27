import XCTest
@testable import Kharchly

/// Stands in for the backup server, with the same rules.
final class FakeServer: URLProtocol {
    nonisolated(unsafe) static var backups: [String: [(at: Int, text: String)]] = [:]
    nonisolated(unsafe) static var tokens: [String: String] = [:]
    nonisolated(unsafe) static var answer: Int?
    nonisolated(unsafe) static var asked: [String] = []
    static var server: CloudServer { let c = URLSessionConfiguration.ephemeral; c.protocolClasses = [FakeServer.self]; return CloudServer(session: URLSession(configuration: c)) }
    static func reset() { backups = [:]; tokens = [:]; answer = nil; asked = [] }
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}
    override func startLoading() {
        if Self.answer == 0 { client?.urlProtocol(self, didFailWithError: URLError(.notConnectedToInternet)); return }
        let parts = request.url!.path.split(separator: "/").map(String.init), vault = parts[1], method = request.httpMethod!
        Self.asked.append(request.url!.host() == "elsewhere.example" ? "ELSEWHERE" : method)
        func reply(_ status: Int, _ body: String = "") {
            client?.urlProtocol(self, didReceive: HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: Data(body.utf8)); client?.urlProtocolDidFinishLoading(self)
        }
        // As if somebody in between sent the app to another address.
        if Self.answer == 307, let away = URL(string: "https://elsewhere.example/v1/x") {
            var next = request; next.url = away
            client?.urlProtocol(self, wasRedirectedTo: next, redirectResponse: HTTPURLResponse(url: request.url!, statusCode: 307, httpVersion: nil, headerFields: ["Location": away.absoluteString])!)
            client?.urlProtocol(self, didFailWithError: CocoaError(.userCancelled)); return // how Apple's own example hands over a redirect
        }
        if let status = Self.answer { return reply(status) }
        guard request.value(forHTTPHeaderField: "origin") == CloudServer.origin else { return reply(403) }
        let token = request.value(forHTTPHeaderField: "authorization")!
        if method == "PUT" {
            guard Self.tokens[vault] == nil || Self.tokens[vault] == token else { return reply(404) }
            Self.tokens[vault] = token
            var body = Data()
            if let stream = request.httpBodyStream { stream.open(); var part = [UInt8](repeating: 0, count: 65536); while case let n = stream.read(&part, maxLength: part.count), n > 0 { body.append(contentsOf: part[0..<n]) } } else { body = request.httpBody ?? Data() }
            let at = max(Int(Date().timeIntervalSince1970 * 1000), (Self.backups[vault]?.first?.at ?? 0) + 1)
            Self.backups[vault] = Array(([(at, String(decoding: body, as: UTF8.self))] + (Self.backups[vault] ?? [])).prefix(5))
            return reply(200, #"{"at":\#(at)}"#)
        }
        guard Self.tokens[vault] == token, let list = Self.backups[vault] else { return reply(404) }
        if method == "DELETE" { Self.backups[vault] = nil; Self.tokens[vault] = nil; return reply(204) }
        if parts.count == 3 { return list.first { String($0.at) == parts[2] }.map { reply(200, $0.text) } ?? reply(404) }
        reply(200, #"{"backups":[\#(list.map { #"{"at":\#($0.at),"size":\#($0.text.count)}"# }.joined(separator: ","))]}"#)
    }
}

@MainActor
final class CloudTests: XCTestCase {
    override func setUp() async throws { FakeServer.reset() }
    private func make() -> (Store, CloudKeeper) { let s = Store(file: URL.temporaryDirectory.appending(path: "\(UUID().uuidString)/kharchly.json")); s.open(); return (s, CloudKeeper(s, server: FakeServer.server)) }
    private func spend(_ s: Store, _ amount: Paise) { s.save(Entry(id: Store.newId(), amount: amount, categoryId: "food", note: "Chai", mode: .upi, date: s.today, createdAt: Store.stamp(), time: "10:00"), replacing: nil) }

    func testBackingUpAndGettingItBackOnAnotherPhone() async throws {
        let (a, keeper) = make(), code = Vault.newCode(); spend(a, 1000); a.commit { $0.settings.onboarded = true; $0.settings.lock = LockChoice(pin: Pin.make("1234")) }
        let first = await keeper.start(code, every: 1); XCTAssertNil(first); XCTAssertNotNil(a.data.settings.cloud?.last); XCTAssertFalse(keeper.busy)
        // Nothing the server holds can be read, and neither the code nor the lock is in the backup itself.
        let held = FakeServer.backups.values.first![0].text; XCTAssertFalse(held.contains("Chai"))
        let plain = String(decoding: try Vault.unseal(held, Vault.keys(code)), as: UTF8.self); XCTAssertTrue(plain.contains("Chai")); XCTAssertFalse(plain.contains(code)); XCTAssertFalse(plain.contains("salt")); XCTAssertTrue(plain.contains(#""every":1"#))
        // Unchanged data isn't sent again. Changed data is.
        var out = await keeper.now(); XCTAssertEqual(out, .same); spend(a, 2000); out = await keeper.now(); XCTAssertEqual(out, .done); XCTAssertEqual(FakeServer.backups.values.first?.count, 2)

        let (b, other) = make(); b.commit { $0.settings.lock = LockChoice(face: true); $0.settings.reminders.on = true }
        let list = try await other.list(code); XCTAssertEqual(list.count, 2)
        try await other.restore(code, list[0].at, newest: list[0].at, typed: true)
        XCTAssertEqual(b.data.entries, a.data.entries); XCTAssertTrue(b.data.settings.onboarded)
        XCTAssertEqual(b.data.settings.cloud?.code, code); XCTAssertEqual(b.data.settings.cloud?.every, 1); XCTAssertEqual(b.data.settings.cloud?.last, list[0].at)
        XCTAssertEqual(b.data.settings.lock?.face, true, "this phone's own lock stays"); XCTAssertTrue(b.data.settings.reminders.on)
        // An earlier one, from the same phone: the schedule stays as it was.
        let plan = a.data.settings.cloud; try await keeper.restore(code, list[1].at, newest: list[0].at, typed: false); XCTAssertEqual(a.data.entries.map(\.amount), [1000]); XCTAssertEqual(a.data.settings.cloud, plan); XCTAssertNotNil(a.data.settings.lock?.pin)

        do { _ = try await other.list(Vault.newCode()); XCTFail("found nothing's backups") } catch { XCTAssertEqual(error as? CloudServer.Trouble, .missing) }
        let gone = await keeper.erase(); XCTAssertNil(gone); XCTAssertNil(a.data.settings.cloud); XCTAssertTrue(FakeServer.backups.isEmpty)
    }
    func testItIsNeverSentElsewhere() async throws {
        let from = URL(string: CloudServer.address)!, away = URLRequest(url: URL(string: "https://elsewhere.example")!), session = URLSession(configuration: .ephemeral)
        let next = await StayPut().urlSession(session, task: session.dataTask(with: from), willPerformHTTPRedirection: HTTPURLResponse(url: from, statusCode: 307, httpVersion: nil, headerFields: nil)!, newRequest: away)
        XCTAssertNil(next)
    }
    func testARedirectIsNoBackup() async throws {
        let (s, keeper) = make(); spend(s, 1000); FakeServer.answer = 307
        let went = await keeper.start(Vault.newCode(), every: 7); XCTAssertNotNil(went, "not taken for a backup"); XCTAssertNil(s.data.settings.cloud?.last); XCTAssertEqual(FakeServer.asked, ["PUT"])
    }
    func testItRunsByItselfAndSurvivesTrouble() async throws {
        let (s, keeper) = make(); spend(s, 1000)
        await keeper.auto(); XCTAssertEqual(FakeServer.asked, [], "off until turned on")
        FakeServer.answer = 0
        let first = await keeper.start(Vault.newCode(), every: 7); XCTAssertEqual(first, .offline); XCTAssertEqual(keeper.trouble, .offline); XCTAssertNotNil(s.data.settings.cloud, "stays on, to try again"); XCTAssertNil(s.data.settings.cloud?.last)
        FakeServer.answer = nil
        await keeper.auto(); XCTAssertNil(keeper.trouble); XCTAssertEqual(FakeServer.asked, ["PUT"])
        spend(s, 2000); await keeper.auto(); XCTAssertEqual(FakeServer.asked.count, 1, "not due yet")
        s.commit { $0.settings.cloud?.last = Store.stamp() - 8 * 86_400_000 }
        FakeServer.answer = 429; await keeper.auto(); XCTAssertEqual(keeper.trouble, .busy); FakeServer.answer = nil
        await keeper.auto(); XCTAssertEqual(FakeServer.asked.count, 2, "waits before trying again")
        let now = await keeper.now(); XCTAssertEqual(now, .done); XCTAssertEqual(FakeServer.backups.values.first?.count, 2)
        for (status, why) in [(413, CloudServer.Trouble.big), (507, .full), (500, .server), (404, .missing)] { spend(s, status); FakeServer.answer = status; let r = await keeper.now(); XCTAssertEqual(r, .failed(why)) }
        let erased = await keeper.erase(); XCTAssertNil(erased, "already gone counts as deleted"); XCTAssertNil(s.data.settings.cloud)
    }
    func testADamagedBackupChangesNothing() async throws {
        let (s, keeper) = make(), code = Vault.newCode(); spend(s, 1000); _ = await keeper.start(code, every: 7)
        let vault = FakeServer.backups.keys.first!, at = FakeServer.backups[vault]![0].at, before = s.data
        FakeServer.backups[vault]![0].text = try Vault.seal(Data(#"{"app":"kharchly","version":4,"data":{"entries":5}}"#.utf8), Vault.keys(code))
        do { try await keeper.restore(code, at, newest: at, typed: false); XCTFail("restored it") } catch { XCTAssertTrue(CloudKeeper.words(error).contains("damaged"), CloudKeeper.words(error)) }
        FakeServer.backups[vault]![0].text = "k1.AAAA"
        do { try await keeper.restore(code, at, newest: at, typed: false); XCTFail("restored it") } catch { XCTAssertTrue(CloudKeeper.words(error).contains("Try an older one"), CloudKeeper.words(error)) }
        XCTAssertEqual(s.data, before)
    }
    func testWrongPinsMeanWaiting() {
        let now = Date(timeIntervalSince1970: 1_800_000_000); Pin.note(right: true)
        for _ in 0..<4 { Pin.note(right: false, now: now) }; XCTAssertEqual(Pin.tries.until.timeIntervalSince(now), 0)
        Pin.note(right: false, now: now); XCTAssertEqual(Pin.tries.until.timeIntervalSince(now), 30); Pin.note(right: false, now: now); XCTAssertEqual(Pin.tries.until.timeIntervalSince(now), 60)
        Pin.note(right: true); XCTAssertEqual(Pin.tries, Pin.Tries())
    }
}
