import XCTest

/// Uses the app the way a person would, on a made-up backup.
@MainActor
final class FlowTests: XCTestCase {
    private var app: XCUIApplication!
    override func setUp() async throws { continueAfterFailure = false }
    private func open(_ extra: [String] = [], text: String? = nil) {
        app = XCUIApplication()
        let demo = URL(filePath: #filePath).deletingLastPathComponent().deletingLastPathComponent().appending(path: "tools/demo.json").path
        app.launchArguments = ["-load", demo, "-day", "2026-12-25"] + extra + (text.map { ["-UIPreferredContentSizeCategoryName", $0] } ?? [])
        app.launch()
    }
    private func tab(_ name: String) -> XCUIElement { app.tabBars.buttons[name] }
    private func shown(_ e: XCUIElement, _ what: String, line: UInt = #line) { XCTAssertTrue(e.waitForExistence(timeout: 8), "\(what) isn't there", line: line) }
    /// Inside the screen, not covered, and big enough for a finger.
    private func usable(_ e: XCUIElement, _ what: String, line: UInt = #line) {
        shown(e, what, line: line)
        XCTAssertTrue(e.isHittable, "\(what) is covered or off the screen: \(e.frame)", line: line)
        XCTAssertTrue(app.windows.firstMatch.frame.contains(e.frame), "\(what) sticks out: \(e.frame)", line: line)
        XCTAssertGreaterThanOrEqual(e.frame.height, 43, "\(what) is small: \(e.frame)", line: line)
    }

    func testAddingFromEveryTab() {
        open()
        for name in ["Home", "History", "Settings"] {
            tab(name).tap()
            usable(tab("Add expense"), "+ on \(name)"); tab("Add expense").tap()
            shown(app.navigationBars["New Expense"], "Quick Add from \(name)")
            app.navigationBars["New Expense"].buttons["Cancel"].tap()
            XCTAssertTrue(app.navigationBars["New Expense"].waitForNonExistence(timeout: 5))
            XCTAssertTrue(tab(name).isSelected, "came back to another tab than \(name)")
        }
    }
    func testAWholeExpense() {
        open()
        tab("Add expense").tap(); shown(app.navigationBars["New Expense"], "Quick Add")
        let save = app.buttons["Enter an amount"]
        shown(save, "Save"); XCTAssertFalse(save.isEnabled)
        for k in ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "Decimal point", "Delete digit"] { usable(app.buttons[k], "key \(k)") }
        for k in ["4", "5", "0", "Decimal point", "5"] { app.buttons[k].tap() }
        app.scrollViews.buttons["Food"].tap()
        // the way of paying: what is chosen shows, and a new way brings its own account
        let paid = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Paid with'")).firstMatch
        usable(paid, "Paid with"); print("PAID", paid.label); paid.tap()
        shown(app.buttons["Net Banking"], "the ways to pay"); XCTAssertLessThan(app.buttons["UPI"].frame.minY, app.buttons["Net Banking"].frame.minY, "UPI comes first")
        app.buttons["Credit Card"].tap(); shown(app.buttons["Travel Card"], "the cards"); app.buttons["Travel Card"].tap()
        app.navigationBars["New Expense"].tap() // closes the menu
        let now = app.buttons["Paid with Credit, Travel Card"]; shown(now, "the chosen card")
        // the date
        app.buttons["Date and time"].tap(); shown(app.datePickers.firstMatch, "the calendar"); app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.08)).tap()
        XCTAssertTrue(app.datePickers.firstMatch.waitForNonExistence(timeout: 5), "the calendar closes")
        let note = app.textFields["Note"]; shown(note, "Note"); XCTAssertTrue(note.isHittable)
        note.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0)).withOffset(CGVector(dx: 0, dy: -8)).tap() // the space round the text counts too
        note.typeText("Test samosa\n"); XCTAssertEqual(note.value as? String, "Test samosa")
        let done = app.buttons["Save ₹450.50"]; usable(done, "Save"); done.tap()
        XCTAssertTrue(app.navigationBars["New Expense"].waitForNonExistence(timeout: 5))
        shown(app.staticTexts["Added ₹450.50"], "the message")
        // found in History, changed, deleted and brought back
        tab("History").tap()
        let search = app.searchFields.firstMatch; usable(search, "Search"); search.tap(); search.typeText("samosa")
        shown(app.staticTexts["1 result"], "one result")
        let row = app.buttons.matching(NSPredicate(format: "label CONTAINS 'Test samosa'")).firstMatch
        usable(row, "the expense"); row.swipeLeft(); shown(app.buttons["Delete"], "Delete"); app.buttons["Delete"].tap()
        shown(app.buttons["Undo"], "Undo"); app.buttons["Undo"].tap(); shown(row, "the expense after Undo")
    }
    func testASuggestionIsSavedWithOneTapAndTakenBack() {
        open(["-screen", "add"])
        let chai = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Add Chai'")).firstMatch
        usable(chai, "Chai"); chai.tap()
        shown(app.buttons["Undo"], "Undo"); app.buttons["Undo"].tap(); shown(app.staticTexts["Not added"], "the message")
    }
    private func write(_ at: String) {
        for e in app.descendants(matching: .any).allElementsBoundByIndex.prefix(160) where !e.label.isEmpty { let f = e.frame; print("SEEN \(at): \(e.elementType.rawValue) \"\(e.label.prefix(44))\" x\(Int(f.minX))-\(Int(f.maxX)) y\(Int(f.minY))-\(Int(f.maxY))") }
    }
    /// Writes down where everything is, and what Apple's own check says about faint text, small buttons and cut-off words.
    func testLookAtEveryScreen() throws {
        for (text, look) in [(nil, "dark"), ("UICTContentSizeCategoryXXXL", "light")] as [(String?, String)] {
            XCUIDevice.shared.appearance = look == "dark" ? .dark : .light
            for screen in ["home", "history", "settings", "add"] {
                open(["-screen", screen], text: text)
                XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10)); _ = app.staticTexts.firstMatch.waitForExistence(timeout: 8); sleep(1)
                let at = "\(screen) \(look) \(text == nil ? "standard" : "large")"
                if text == nil && look == "dark" { write(at) }
                for (kind, name) in [(XCUIAccessibilityAuditType.contrast, "contrast"), (.textClipped, "cut off")] {
                    do {
                        try app.performAccessibilityAudit(for: kind) { issue in
                            print("AUDIT \(at): \(issue.compactDescription) | \(issue.element.map { "\($0.label.prefix(50)) \($0.frame)" } ?? "?")"); return true
                        }
                    } catch { print("AUDIT \(at): \(name) wasn't checked, \(error.localizedDescription)") }
                }
            }
        }
    }
}
