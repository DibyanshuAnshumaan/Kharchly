import notify
import XCTest

/// Not a check, but a measure: how busy the app keeps the screen's thread while it is used. It runs on its own ("Speed:" in the commit message).
@MainActor
final class SpeedTests: XCTestCase {
    private var app: XCUIApplication!
    private let path = "/tmp/kharchly-meter.txt"
    private func pause(_ seconds: Double) { Thread.sleep(forTimeInterval: seconds) }
    private func read() -> String {
        try? FileManager.default.removeItem(atPath: path); notify_post("kharchly.meter")
        for _ in 0..<100 { pause(0.2); if let text = try? String(contentsOfFile: path, encoding: .utf8), !text.isEmpty { return text } }
        return "nothing"
    }
    private let effects = ProcessInfo.processInfo.environment["EFFECTS"] ?? "full"
    private func phase(_ what: String, _ work: () -> Void) {
        let name = "\(effects), \(what)"
        pause(1); _ = read(); print("SEEN at \(Int(Date().timeIntervalSince1970)) \(name)"); work(); pause(0.8)
        let lines = read().split(separator: "\n")
        print("SEEN speed \(name): \(lines.first ?? "nothing")"); for l in lines.dropFirst() { print("HEAVY \(l)") }
    }
    /// Taps by place, because looking a button up keeps the app busy too.
    private func spot(_ e: XCUIElement) -> XCUICoordinate { let f = e.frame; return app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: f.midX, dy: f.midY)) }
    private func swipe(up: Bool) {
        let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: up ? 0.75 : 0.3)), to = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: up ? 0.25 : 0.8))
        from.press(forDuration: 0.02, thenDragTo: to, withVelocity: .fast, thenHoldForDuration: 0)
    }

    func testSpeed() throws {
        app = XCUIApplication()
        let demo = URL(filePath: #filePath).deletingLastPathComponent().deletingLastPathComponent().appending(path: "tools/demo.json").path
        app.launchArguments = ["-load", demo, "-day", "2026-12-25", "-meter", path] + ["-effects", effects]
        app.launch(); pause(3)
        let tabs = ["Home", "History", "Bills", "Money"].map { spot(app.tabBars.buttons[$0].firstMatch) }, plus = spot(app.tabBars.buttons["Add expense"].firstMatch)
        phase("first visit to each tab") { for t in tabs.dropFirst() + tabs.prefix(1) { t.tap(); pause(0.6) } }
        phase("tabs, 12 changes") { for _ in 0..<3 { for t in tabs.dropFirst() + tabs.prefix(1) { t.tap(); pause(0.4) } } }
        phase("scroll Home") { for _ in 0..<3 { swipe(up: true); pause(0.5) }; for _ in 0..<4 { swipe(up: false); pause(0.5) } }
        phase("scroll Home gently") { for _ in 0..<2 { swipe(up: true); swipe(up: false); pause(0.5) } }
        let older = spot(app.buttons["Show November 2026"].firstMatch), gear = spot(app.buttons["Settings"].firstMatch)
        phase("another month, 1 change") { older.tap(); pause(0.6) }
        let newer = spot(app.buttons["Show December 2026"].firstMatch)
        phase("back to this month") { newer.tap(); pause(0.6) }
        phase("open Settings") { gear.tap(); pause(1) }
        let back = app.navigationBars.buttons.firstMatch; if back.exists { let b = spot(back); phase("leave Settings") { b.tap(); pause(1) } }
        phase("open Quick Add") { plus.tap(); pause(1) }
        let keys = ["1", "2", "3", "4"].map { spot(app.buttons[$0].firstMatch) }, erase = spot(app.buttons["Delete digit"].firstMatch), cancel = spot(app.buttons["Cancel"].firstMatch)
        phase("8 digits") { for k in keys { k.tap() }; for _ in 0..<4 { erase.tap() } }
        let food = spot(app.buttons["Food"].firstMatch), bus = spot(app.buttons["Travel"].firstMatch)
        phase("4 categories") { food.tap(); bus.tap(); food.tap(); bus.tap() }
        phase("close Quick Add") { cancel.tap(); pause(1) }
        phase("open and close Quick Add 3 times") { for _ in 0..<3 { plus.tap(); pause(1); cancel.tap(); pause(1) } }
        plus.tap(); pause(1); keys[0].tap(); keys[1].tap(); food.tap(); pause(0.4)
        let save = spot(app.buttons["Save ₹12"].firstMatch)
        phase("save an expense") { save.tap(); pause(1.6) }
        tabs[1].tap(); pause(1)
        phase("scroll History") { for _ in 0..<4 { swipe(up: true); pause(0.5) }; for _ in 0..<4 { swipe(up: false); pause(0.5) } }
        tabs[3].tap(); pause(1)
        phase("scroll Money") { for _ in 0..<2 { swipe(up: true); pause(0.5) }; for _ in 0..<3 { swipe(up: false); pause(0.5) } }
        print("SEEN at \(Int(Date().timeIntervalSince1970)) end")
    }
}
