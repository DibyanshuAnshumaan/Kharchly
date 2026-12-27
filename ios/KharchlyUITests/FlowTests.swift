import notify
import XCTest

/// Uses the app the way a person would, on a made-up backup.
@MainActor
final class FlowTests: XCTestCase {
    private var app: XCUIApplication!
    private struct Stop: Error {}
    // One fault doesn't hide the next. A missing step still ends its test.
    override func setUp() async throws { continueAfterFailure = true }
    private func open(_ extra: [String] = [], text: String? = nil) {
        app = XCUIApplication()
        let demo = URL(filePath: #filePath).deletingLastPathComponent().deletingLastPathComponent().appending(path: "tools/demo.json").path
        app.launchArguments = ["-load", demo, "-day", "2026-12-25"] + extra + (text.map { ["-UIPreferredContentSizeCategoryName", $0] } ?? [])
        app.launch()
    }
    /// After scrolling the bar shrinks, and from iOS 27 the + is then listed on its own.
    private func tab(_ name: String) -> XCUIElement { let inBar = app.tabBars.buttons[name].firstMatch; return inBar.exists || name != "Add expense" ? inBar : app.buttons[name].firstMatch }
    private func button(_ start: String) -> XCUIElement { app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", start)).firstMatch }
    /// A button at the top of a page. From iOS 27 these aren't listed under its bar any more.
    private func top(_ page: String, _ name: String) -> XCUIElement { let inBar = app.navigationBars[page].buttons[name].firstMatch; return inBar.exists ? inBar : app.buttons[name].firstMatch }
    private func back() {
        let ways = [app.navigationBars.buttons["Money"].firstMatch, app.buttons["BackButton"].firstMatch, app.buttons["Back"].firstMatch]
        (ways.first { $0.exists } ?? ways[0]).tap()
    }
    private func shown(_ e: XCUIElement, _ what: String, line: UInt = #line) throws {
        if !e.waitForExistence(timeout: 8) { XCTFail("\(what) isn't there", line: line); write("missing \(what)"); throw Stop() }
    }
    /// Text anywhere, on its own or as part of a row.
    private func says(_ text: String, line: UInt = #line) throws { try shown(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch, "“\(text)”", line: line) }
    /// Inside the screen, not covered, and big enough for a finger.
    private func usable(_ e: XCUIElement, _ what: String, line: UInt = #line) throws {
        try shown(e, what, line: line)
        XCTAssertTrue(e.isHittable, "\(what) is covered or off the screen: \(e.frame)", line: line)
        XCTAssertTrue(app.windows.firstMatch.frame.contains(e.frame), "\(what) sticks out: \(e.frame)", line: line)
        XCTAssertGreaterThanOrEqual(e.frame.height, 43, "\(what) is small: \(e.frame)", line: line)
    }
    private func tapped(_ e: XCUIElement, _ what: String, line: UInt = #line) throws { try usable(e, what, line: line); e.tap() }
    private func scrolled(to e: XCUIElement, _ what: String, line: UInt = #line) throws {
        for _ in 0..<6 where !(e.exists && e.isHittable) { app.swipeUp() }
        try shown(e, what, line: line)
    }

    func testAddingFromEveryTab() throws {
        open()
        for name in ["Home", "History", "Bills", "Money"] {
            tab(name).tap()
            try tapped(tab("Add expense"), "+ on \(name)")
            try shown(app.navigationBars["New Expense"], "Quick Add from \(name)")
            top("New Expense", "Cancel").tap()
            XCTAssertTrue(app.navigationBars["New Expense"].waitForNonExistence(timeout: 5))
            XCTAssertTrue(tab(name).isSelected, "came back to another tab than \(name)")
        }
        tab("Home").tap(); app.buttons["Settings"].tap(); try shown(app.navigationBars["Settings"], "Settings"); try says("Remind me about bills")
    }
    func testAWholeExpense() throws {
        open()
        tab("Add expense").tap(); try shown(app.navigationBars["New Expense"], "Quick Add")
        let save = app.buttons["Enter an amount"]
        try shown(save, "Save"); XCTAssertFalse(save.isEnabled)
        for k in ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "Decimal point", "Delete digit"] { try usable(app.buttons[k], "key \(k)") }
        for k in ["4", "5", "0", "Decimal point", "5"] { app.buttons[k].tap() }
        app.scrollViews.buttons["Food"].tap()
        // the way of paying: what is chosen shows, and a new way brings its own account
        try tapped(button("Paid with"), "Paid with")
        try shown(app.buttons["Net Banking"], "the ways to pay"); XCTAssertLessThan(app.buttons["UPI"].frame.minY, app.buttons["Net Banking"].frame.minY, "UPI comes first")
        // The menu closes after each choice. For another card it opens again.
        app.buttons["Credit Card"].tap(); XCTAssertTrue(app.buttons["Net Banking"].waitForNonExistence(timeout: 5), "the menu closes by itself")
        try tapped(button("Paid with Credit"), "the way of paying"); try shown(app.buttons["Travel Card"], "the cards"); app.buttons["Travel Card"].tap()
        XCTAssertTrue(app.buttons["Net Banking"].waitForNonExistence(timeout: 5), "the menu closes again"); try shown(app.buttons["Paid with Credit, Travel Card"], "the chosen card")
        // the date
        let when = app.buttons["Date and time"], calendar = app.datePickers.firstMatch, before = when.value as? String
        when.tap(); try shown(calendar, "the calendar"); write("calendar"); try tapped(app.buttons["Done"].firstMatch, "Done"); XCTAssertTrue(calendar.waitForNonExistence(timeout: 5), "Done closes the calendar"); XCTAssertEqual(when.value as? String, before)
        when.tap(); try shown(calendar, "the calendar"); app.buttons["Previous Month"].firstMatch.tap(); sleep(1); XCTAssertTrue(calendar.exists, "looking at another month doesn't close it")
        for x in [0.5, 0.36] where calendar.exists { calendar.coordinate(withNormalizedOffset: CGVector(dx: x, dy: 0.45)).tap(); _ = calendar.waitForNonExistence(timeout: 3) }
        XCTAssertFalse(calendar.exists, "tapping a day closes the calendar"); XCTAssertNotEqual(when.value as? String, before, "and the day is taken")
        when.tap(); try shown(calendar, "the calendar"); app.buttons["Next Month"].firstMatch.tap(); for x in [0.08, 0.22, 0.36, 0.5, 0.64, 0.78, 0.92] where calendar.exists { calendar.coordinate(withNormalizedOffset: CGVector(dx: x, dy: 0.36)).tap(); _ = calendar.waitForNonExistence(timeout: 1) }
        if calendar.exists { app.buttons["Done"].firstMatch.tap() }
        let note = app.textFields["Note"]; try shown(note, "Note"); XCTAssertTrue(note.isHittable)
        // The space round the text counts too.
        note.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0)).withOffset(CGVector(dx: 0, dy: -8)).tap()
        note.typeText("Test samosa\n"); XCTAssertEqual(note.value as? String, "Test samosa")
        try tapped(app.buttons["Save ₹450.50"], "Save")
        XCTAssertTrue(app.navigationBars["New Expense"].waitForNonExistence(timeout: 5))
        try says("Added ₹450.50")
        // found in History, deleted and brought back
        tab("History").tap()
        let search = app.searchFields.firstMatch; try tapped(search, "Search"); search.typeText("samosa")
        try shown(app.staticTexts["1 result"], "one result")
        let row = app.buttons.matching(NSPredicate(format: "label CONTAINS 'Test samosa'")).firstMatch
        try usable(row, "the expense"); row.swipeLeft(); try shown(app.buttons["Delete"], "Delete"); app.buttons["Delete"].tap()
        try shown(app.buttons["Undo"], "Undo"); app.buttons["Undo"].tap(); try shown(row, "the expense after Undo")
    }
    func testASuggestionIsSavedWithOneTapAndTakenBack() throws {
        open(["-screen", "add"])
        try tapped(button("Add Chai"), "Chai")
        try shown(app.buttons["Undo"], "Undo"); app.buttons["Undo"].tap(); try says("Not added")
    }
    func testBills() throws {
        open(["-screen", "bills"])
        try says("December 2026"); try says("Overdue")
        write("bills")
        // one tap pays, and Undo takes it back
        try scrolled(to: app.buttons["Mark Library paid"], "Mark Paid"); try tapped(app.buttons["Mark Library paid"], "Mark Paid")
        try says("Library is marked paid, next due 20 Jan"); try tapped(app.buttons["Undo"], "Undo"); try shown(app.buttons["Mark Library paid"], "Library, open again")
        // the bill itself, its payment, and skipping it
        try scrolled(to: button("Wi-Fi,"), "Wi-Fi"); button("Wi-Fi,").tap()
        try shown(app.navigationBars["Wi-Fi"], "the bill"); try usable(app.buttons["Skip to 30 Jan"], "Skip"); try tapped(app.buttons["Log Payment"], "Log Payment")
        try shown(app.navigationBars["Log Payment"], "the payment"); try tapped(app.buttons["Save ₹799"], "Save")
        try says("Wi-Fi is marked paid, next due 30 Jan")
        // a new one
        top("Bills", "Add bill").tap(); try shown(app.navigationBars["New Bill"], "the form")
        XCTAssertFalse(top("New Bill", "Save").isEnabled)
        app.textFields["Name"].tap(); app.textFields["Name"].typeText("Gym"); app.textFields["Amount"].tap(); app.textFields["Amount"].typeText("1200")
        app.swipeUp(); try shown(app.buttons["Rent"], "the categories"); app.buttons["Rent"].tap(); write("bill form")
        top("New Bill", "Save").tap(); XCTAssertTrue(app.navigationBars["New Bill"].waitForNonExistence(timeout: 5), "the form closes")
        try says("Gym")
        // an expense with its name is asked about
        if !tab("Add expense").exists { write("small bar"); app.swipeDown(); app.swipeDown() }
        try shown(tab("Add expense"), "+"); tab("Add expense").tap(); try shown(app.navigationBars["New Expense"], "Quick Add")
        for k in ["1", "9", "9"] { app.buttons[k].tap() }
        app.scrollViews.buttons["Bills"].tap(); let note = app.textFields["Note"]; note.tap(); note.typeText("Phone recharge\n"); app.buttons["Save ₹199"].tap()
        try shown(app.alerts["Is this for Phone recharge?"], "the question"); app.alerts.buttons["Yes, Mark It Paid"].tap()
        try says("Phone recharge is marked paid")
    }
    func testAccounts() throws {
        open(["-screen", "money"])
        try says("You have"); write("money")
        try tapped(app.buttons["Money In"], "Money In"); try shown(app.navigationBars["Money In"], "the form")
        for k in ["5", "0", "0"] { try tapped(app.buttons[k], "key \(k)") }; try tapped(app.buttons["Add ₹500"], "Add"); try says("Added ₹500 to Savings")
        try scrolled(to: button("Cash,"), "Cash"); button("Cash,").tap(); try shown(app.navigationBars["Cash"], "Cash"); try says("Balance"); write("cash")
        back()
        // a card: paying its bill starts with what is due
        try scrolled(to: button("Rewards Card,"), "the card"); button("Rewards Card,").tap(); try shown(app.navigationBars["Rewards Card"], "the card's page"); try says("You owe"); write("card")
        try tapped(app.buttons["Pay Bill"], "Pay Bill"); try shown(app.navigationBars["Pay Card Bill"], "paying"); write("pay card"); try tapped(button("Pay ₹"), "Pay"); try says("to Rewards Card")
        top("Rewards Card", "More").tap(); app.buttons["Edit Card"].tap(); try shown(app.navigationBars["Edit Card"], "the card's form"); try says("Statement comes on")
        try scrolled(to: app.buttons["Ocean"], "the themes"); app.buttons["Ocean"].tap(); XCTAssertTrue(app.buttons["Ocean"].isSelected); write("themes"); top("Edit Card", "Save").tap()
        XCTAssertTrue(app.navigationBars["Edit Card"].waitForNonExistence(timeout: 5), "the form closes")
        back()
        // a new account
        try scrolled(to: app.buttons["Add Account"], "Add Account"); app.buttons["Add Account"].tap(); try shown(app.navigationBars["Add Account"], "the account form")
        app.textFields["Name"].tap(); app.textFields["Name"].typeText("Hostel fund")
        button("Balance now").tap(); try shown(app.navigationBars["Balance Now"], "the balance"); keys(["7", "0"]); try tapped(app.buttons["Set to ₹70"], "Set"); XCTAssertTrue(app.navigationBars["Balance Now"].waitForNonExistence(timeout: 5)); sleep(1)
        XCTAssertEqual(app.textFields["Name"].value(forKey: "hasKeyboardFocus") as? Bool, false, "the keyboard stays away"); top("Add Account", "Save").tap(); try says("Hostel fund")
    }
    /// Two number pads can be open, one behind the other. This uses the one in front.
    private func keys(_ list: [String]) { for k in list { let all = app.buttons.matching(identifier: k).allElementsBoundByIndex; (all.first { $0.isHittable } ?? all[0]).tap() } }
    func testFriends() throws {
        open(["-screen", "money"])
        try scrolled(to: button("Riya,"), "Riya"); button("Riya,").tap(); try shown(app.navigationBars["Riya"], "Riya's page"); try says("Riya owes you"); write("friend")
        try tapped(app.buttons["Got Money Back"], "Got Money Back"); try shown(app.navigationBars["Got Money Back"], "the form"); try tapped(app.buttons["Save ₹300"], "Save"); try says("You and Riya are settled up"); try says("All settled up")
        // sharing a new expense, with someone new
        try tapped(app.buttons["I Paid"], "I Paid"); try shown(app.navigationBars["New Expense"], "Quick Add")
        keys(["5", "0", "1"])
        try tapped(app.buttons["Riya owes ₹250.50"], "Split"); try shown(app.navigationBars["Split"], "the split"); write("split")
        app.textFields["Add a friend"].tap(); app.textFields["Add a friend"].typeText("Meera\n"); try shown(button("Meera pays ₹167"), "Meera's share")
        button("Riya pays ₹167").tap(); try shown(app.navigationBars["Riya's Share"], "her share"); keys(["1", "0", "0"]); try tapped(app.buttons["Set ₹100"], "Set"); try shown(button("Meera pays ₹200.50"), "Meera's new share")
        top("Split", "Done").tap(); try shown(app.buttons["2 friends owe ₹300.50"], "the split in words"); write("shared expense")
        app.scrollViews.buttons["Food"].tap(); try tapped(app.buttons["Save ₹501"], "Save"); try says("You paid ₹501"); try says("Riya owes you")
        // one they paid
        try tapped(app.buttons["Riya Paid"], "Riya Paid"); try shown(app.buttons["Enter your share"], "your share"); app.buttons["9"].tap(); app.scrollViews.buttons["Food"].tap(); try tapped(app.buttons["Save ₹9"], "Save"); try says("Riya paid, settled")
        back(); try scrolled(to: button("Meera,"), "Meera in the list")
    }
    func testGoalsAndCategories() throws {
        open(["-screen", "money"])
        try scrolled(to: button("Trip home,"), "the goal"); button("Trip home,").tap(); try shown(app.navigationBars["Trip home"], "the goal's page")
        try tapped(app.buttons["Add Money"], "Add Money"); keys(["5", "0", "0"]); try tapped(app.buttons["Add ₹500"], "Add"); try says("₹2,600"); write("goal")
        app.buttons["Edit"].firstMatch.tap(); try shown(app.navigationBars["Edit Goal"], "its form"); try scrolled(to: app.buttons["Delete Goal"], "Delete Goal"); app.buttons["Delete Goal"].tap(); app.buttons["Delete"].firstMatch.tap(); try says("Trip home deleted")
        try scrolled(to: app.buttons["New Goal"], "New Goal"); app.buttons["New Goal"].tap(); try shown(app.navigationBars["New Goal"], "a new one")
        app.textFields["Name"].tap(); app.textFields["Name"].typeText("Guitar"); app.textFields["Target"].tap(); app.textFields["Target"].typeText("8000"); top("New Goal", "Save").tap(); try says("Guitar")
        // a category, with a limit
        if !tab("Home").exists { app.swipeDown() }; tab("Home").tap(); app.buttons["Settings"].tap(); try tapped(button("Categories and Limits"), "Categories"); try shown(app.navigationBars["Categories"], "the categories"); write("categories")
        try scrolled(to: app.buttons["New Category"], "New Category"); app.buttons["New Category"].tap(); try shown(app.navigationBars["New Category"], "the form")
        app.textFields["Name"].tap(); app.textFields["Name"].typeText("Food"); try says("You already have a category called Food."); XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: NSPredicate(format: "isEnabled == false"), object: top("New Category", "Save"))], timeout: 5), .completed, "the name is taken"); app.textFields["Name"].typeText(" court")
        button("Monthly limit").tap(); keys(["2", "0", "0"]); try tapped(app.buttons["Set ₹200"], "Set"); write("category form"); top("New Category", "Save").tap(); try says("₹0 of ₹200")
    }
    private static let receipt = URL(filePath: #filePath).deletingLastPathComponent().deletingLastPathComponent().appending(path: "tools/receipt.jpg").path
    /// A receipt fills in a new expense, stays with it, and goes when it's taken off.
    func testReceipts() throws {
        open(["-screen", "add", "-scan", Self.receipt])
        try shown(app.navigationBars["New Expense"], "Quick Add"); try says("Read from the picture. Check it before saving."); write("read")
        XCTAssertEqual(app.textFields["Note"].value as? String, "Corner Kitchen"); XCTAssertTrue((app.buttons["Date and time"].value as? String ?? "").contains("24"), "the day on the receipt")
        app.scrollViews.buttons["Food"].tap(); try tapped(app.buttons["Save ₹451"], "Save"); try says("Added ₹451")
        // History shows it has one, and can show only those
        tab("History").tap(); try tapped(button("Receipts"), "the filter"); try says("Corner Kitchen"); write("history receipts")
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'Corner Kitchen'")).firstMatch.tap(); try shown(app.navigationBars["Edit Expense"], "the expense")
        // A tap shows it as big as the screen, with a way to share it and to take it off.
        try tapped(app.buttons["Receipt 1"], "the picture"); try shown(app.navigationBars["Receipt"], "the picture, big"); sleep(1); write("looking"); let big = app.images["Picture of the receipt"]; try shown(big, "the picture itself"); big.doubleTap(); sleep(1); print("SEEN zoomed: \(big.frame)"); XCTAssertGreaterThan(big.frame.width, 500, "tapping twice looks closer"); XCTAssertTrue(button("Share").exists)
        top("Receipt", "Close").tap(); try shown(app.navigationBars["Edit Expense"], "back at the expense"); try tapped(app.buttons["Receipt 1"], "the picture, again"); try shown(app.navigationBars["Receipt"], "the picture, big"); top("Receipt", "Remove").tap(); try shown(app.navigationBars["Edit Expense"], "back at the expense")
        XCTAssertTrue(app.buttons["Receipt 1"].waitForNonExistence(timeout: 5)); try tapped(app.buttons["Save ₹451"], "Save"); XCTAssertTrue(app.navigationBars["Edit Expense"].waitForNonExistence(timeout: 5))
        try says("Nothing with a receipt this month.")
        // The iPhone's own photo picker. It comes from outside the app, and the app needs no permission for it.
        tab("Add expense").tap(); try shown(app.navigationBars["New Expense"], "Quick Add"); top("New Expense", "Add a receipt").tap(); try shown(app.buttons["Choose Photo or Screenshot"], "the menu"); write("picture menu"); app.buttons["Choose Photo or Screenshot"].tap()
        let photo = app.images.matching(NSPredicate(format: "label BEGINSWITH 'Photo'")).firstMatch
        if photo.waitForExistence(timeout: 15) { sleep(2); photo.coordinate(withNormalizedOffset: .init(dx: 0.5, dy: 0.5)).tap(); sleep(1); write("photo picker"); let add = app.buttons["Add"].firstMatch; if add.waitForExistence(timeout: 5) { add.tap() }; try shown(app.buttons["Receipt 1"], "the chosen photo"); write("photo chosen") } else { write("photo picker"); XCTFail("no photos to choose from") }
    }
    func testPersonalise() throws {
        open(["-screen", "personalise"])
        try shown(app.navigationBars["Personalise"], "Personalise"); write("personalise")
        try tapped(app.buttons["Teal"], "Teal"); XCTAssertTrue(app.buttons["Teal"].isSelected)
        button("Text size").tap(); try shown(app.buttons["Larger"], "the sizes"); app.buttons["Larger"].tap(); try shown(app.navigationBars["Personalise"], "still here")
        try scrolled(to: app.buttons["8:30 pm"], "the clock"); app.buttons["8:30 pm"].tap(); write("personalised")
        for _ in 0..<3 { app.swipeDown() }; try scrolled(to: button("Home Screen"), "Home Screen"); button("Home Screen").tap(); try shown(app.navigationBars["Home Screen"], "its page")
        app.buttons["Left"].tap(); try says("What's left of this month's budget."); for name in ["Balances", "Friends"] { let s = app.switches[name]; try scrolled(to: s, name); s.switches.firstMatch.tap(); XCTAssertEqual(s.value as? String, "1", name) }; write("home layout")
        // Balances goes to the top.
        let grips = app.images.matching(NSPredicate(format: "label CONTAINS 'eorder'")); print("SEEN grips: \(grips.count) \(app.buttons.matching(NSPredicate(format: "label CONTAINS 'eorder'")).count)")
        app.navigationBars.buttons.firstMatch.tap(); sleep(1); app.navigationBars.buttons.firstMatch.tap(); try shown(app.buttons["Settings"], "Home"); try says("Left this month"); try scrolled(to: app.staticTexts["Balances"], "Balances"); write("home changed"); try scrolled(to: app.buttons["Edit Home"], "Edit Home"); app.buttons["Edit Home"].tap(); try shown(app.navigationBars["Home Screen"], "its page"); try scrolled(to: app.buttons["Back to Standard"], "Back to Standard"); app.buttons["Back to Standard"].tap(); XCTAssertTrue(app.buttons["Back to Standard"].waitForNonExistence(timeout: 5))
    }
    /// What a spot on the screen looks like, as red, green and blue.
    private func colours(_ x: CGFloat, _ ys: [CGFloat]) -> [[Int]] {
        guard let picture = XCUIScreen.main.screenshot().image.cgImage else { return [] }
        let w = picture.width, h = picture.height, scale = CGFloat(w) / app.windows.firstMatch.frame.width; var data = [UInt8](repeating: 0, count: w * h * 4)
        CGContext(data: &data, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)?.draw(picture, in: CGRect(x: 0, y: 0, width: w, height: h))
        return ys.map { y in let i = (min(h - 1, Int(y * scale)) * w + Int(x * scale)) * 4; return data[i..<i + 3].map(Int.init) }
    }
    /// Light effects, chosen by hand here: the simulator has no Low Power Mode.
    func testLightEffects() throws {
        open(["-screen", "personalise"]); try shown(app.navigationBars["Personalise"], "Personalise"); try says("Automatic is using Full")
        let effects = app.segmentedControls.element(boundBy: 1); try usableWidth(effects); effects.buttons["Light"].tap(); try says("easy on the battery"); XCTAssertTrue(effects.buttons["Light"].isSelected); write("light effects")
        effects.buttons["Full"].tap(); try says("even in Low Power Mode"); effects.buttons["Light"].tap()
        app.navigationBars.buttons.firstMatch.tap(); try shown(app.buttons["Settings"], "Home"); app.swipeUp(velocity: .slow); sleep(1)
        // Nothing shows through the top of the page, and the bar stays whole.
        let bar = app.navigationBars.firstMatch.frame, title = app.navigationBars.staticTexts["December"].firstMatch.frame, arrow = app.buttons["Show November 2026"].firstMatch.frame
        // Beside the title and the buttons, which belong there.
        let xs = [title.minX - 8, title.maxX + 6, arrow.minX - 6].filter { $0 > 2 }, ys = stride(from: CGFloat(58), to: bar.maxY - 3, by: 3).map { $0 }, seen = xs.flatMap { colours($0, ys) }
        print("SEEN the top: \(bar), title \(title), arrow \(arrow)")
        func plain(_ c: [Int]) -> Bool { abs(c[0] - 0xF8) < 4 && abs(c[1] - 0xF9) < 4 && abs(c[2] - 0xFA) < 4 }
        for (y, c) in zip(xs.flatMap { x in ys.map { "\(x), \($0)" } }, seen) where !plain(c) { print("SEEN through the top at \(y): \(c)") }
        XCTAssertTrue(ys.count > 5 && !seen.isEmpty && seen.allSatisfy(plain), "something shows through the top")
        XCTAssertFalse(colours(title.maxX + 6, stride(from: bar.maxY + 6, to: bar.maxY + 300, by: 6).map { $0 }).allSatisfy(plain), "there is a page below it"); write("light home")
        for name in ["History", "Bills", "Money", "Home"] { try usable(tab(name), "\(name) after scrolling"); tab(name).tap(); XCTAssertTrue(tab(name).isSelected); app.swipeUp() }
        // The plain button and the plain notice do what the glass ones do.
        try tapped(tab("Add expense"), "+"); try shown(app.navigationBars["New Expense"], "Quick Add"); for k in ["4", "2"] { app.buttons[k].tap() }; app.buttons["Food"].firstMatch.tap(); write("light quick add")
        try tapped(app.buttons["Save ₹42"], "Save"); try says("Added ₹42"); write("light notice")
    }
    private func usableWidth(_ e: XCUIElement, line: UInt = #line) throws { try shown(e, "the choice", line: line); XCTAssertTrue(app.windows.firstMatch.frame.contains(e.frame), "sticks out", line: line) }
    func testExcelAndLinkingABill() throws {
        open(["-screen", "settings"])
        try scrolled(to: button("Export to Excel"), "Export to Excel"); button("Export to Excel").tap(); try shown(app.navigationBars["Export to Excel"], "its page"); try says("December 2026"); write("excel")
        app.buttons["Earlier"].tap(); try says("November 2026"); app.buttons["Whole year"].tap(); try says("expenses"); try tapped(app.buttons["Export"], "Export")
        let share = app.otherElements["ActivityListView"].firstMatch; if !share.waitForExistence(timeout: 12) { write("sharing"); XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'Kharchly 2026'")).firstMatch.exists, "the share sheet") }; write("share sheet")
        // An old expense is tied to a bill by hand.
        open(["-screen", "history"]); let row = app.buttons.matching(NSPredicate(format: "label CONTAINS 'Lunch'")).firstMatch; try scrolled(to: row, "an expense"); row.tap(); try shown(app.navigationBars["Edit Expense"], "the expense")
        try tapped(app.buttons["Link a bill"], "Link a bill"); try shown(app.navigationBars["Recurring Payment"], "the bills"); write("link"); button("Wi-Fi").tap(); try shown(button("Wi-Fi, due"), "the chosen bill"); try tapped(button("Save ₹"), "Save"); try says("Wi-Fi is marked paid")
    }
    /// Puts the real widgets on the simulator's Home Screen, looks at what they say, and taps one.
    func testWidgetsOnTheHomeScreen() throws {
        open(["-screen", "widgets"]); try shown(app.navigationBars["Widgets"], "the widgets page"); try says("Search for Kharchly and pick one."); sleep(2); write("widgets page")
        let phone = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        func look(_ at: String) { if let all = try? phone.snapshot() { func walk(_ s: XCUIElementSnapshot) { if !s.label.isEmpty { print("SEEN \(at): \(s.elementType.rawValue) \"\(s.label.prefix(90))\"") }; for c in s.children { walk(c) } }; walk(all) } }
        func add(_ swipes: Int) throws {
            XCUIDevice.shared.press(.home); sleep(1); XCUIDevice.shared.press(.home); sleep(1)
            phone.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.72)).press(forDuration: 2.5)
            let edit = phone.buttons["Edit"].firstMatch; if !edit.waitForExistence(timeout: 6) { look("home screen"); XCTFail("the Home Screen doesn't open for editing"); throw Stop() }
            edit.tap(); let new = phone.buttons["Add Widget"].firstMatch; try shown(new, "Add Widget"); new.tap()
            let find = phone.searchFields.firstMatch; if !find.waitForExistence(timeout: 10) { look("gallery"); XCTFail("no widget gallery"); throw Stop() }
            find.tap(); find.typeText("Kharchly"); sleep(2)
            let found = phone.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Kharchly'")); sleep(2)
            guard let ours = found.allElementsBoundByIndex.first(where: { $0.elementType != .searchField && $0.isHittable }) else { look("search"); XCTFail("Kharchly has no widgets"); throw Stop() }
            ours.tap(); sleep(2); for _ in 0..<swipes { phone.swipeLeft(); sleep(1) }
            if swipes == 0 { look("gallery page") }
            let put = phone.buttons.matching(NSPredicate(format: "label CONTAINS 'Add Widget'")).firstMatch; try shown(put, "Add Widget"); put.tap(); sleep(2)
            for name in ["Done", "Dismiss"] where phone.buttons[name].firstMatch.exists { phone.buttons[name].firstMatch.tap(); break }
            XCUIDevice.shared.press(.home); sleep(3)
        }
        try add(0); look("safe widget"); let safe = phone.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Safe today'")).firstMatch; XCTAssertTrue(safe.waitForExistence(timeout: 10), "the widget shows what's safe"); print("SEEN widget says: \(safe.label)")
        try add(1); look("quick add widget"); let chai = phone.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Add ' AND label CONTAINS '₹'")).firstMatch
        if chai.waitForExistence(timeout: 8) { print("SEEN widget offers: \(chai.label)"); chai.tap(); let undo = phone.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Undo '")).firstMatch; XCTAssertTrue(undo.waitForExistence(timeout: 10), "one tap adds it"); look("after the tap") } else { XCTFail("nothing to add in the widget") }
        // The app takes in what was tapped.
        app.activate(); try says("Added "); write("after the widget")
    }
    func testInsights() throws {
        open()
        try scrolled(to: app.buttons["Insights"], "Insights"); app.buttons["Insights"].tap(); try shown(app.navigationBars["Insights"], "Insights"); try says("Spent in December"); write("insights")
        try scrolled(to: app.buttons["Show More"], "Show More"); app.buttons["Show More"].tap(); try says("How you paid"); try says("Biggest expenses"); write("more insights")
        for _ in 0..<4 { app.swipeDown() }
        button("Food,").tap(); XCTAssertTrue(tab("History").isSelected, "a category opens History")
    }
    func testThePinKeepsTheAppShut() throws {
        open(["-screen", "settings"])
        try scrolled(to: button("App Lock"), "App Lock"); button("App Lock").tap(); try shown(app.navigationBars["App Lock"], "App Lock")
        func type(_ pin: String) { for d in pin { app.buttons[String(d)].firstMatch.tap() } }
        sleep(1); app.switches["PIN"].switches.firstMatch.tap()
        if !app.staticTexts["Enter 4 digits"].waitForExistence(timeout: 6) { print("SEEN pin: \(app.switches["PIN"].value ?? "?") after one tap"); app.switches["PIN"].switches.firstMatch.tap() }
        try says("Enter 4 digits"); write("new pin"); type("2580"); try says("Enter the same 4 digits again"); type("2580"); try says("PIN is on")
        button("Lock,").tap(); app.buttons["Immediately"].tap(); write("app lock")
        XCUIDevice.shared.press(.home); sleep(2); app.activate()
        try says("Kharchly is locked"); try says("Enter your PIN"); write("locked"); XCTAssertFalse(app.switches["PIN"].exists && app.switches["PIN"].isHittable, "covered")
        type("1111"); try says("Wrong PIN"); type("2580"); XCTAssertTrue(app.staticTexts["Kharchly is locked"].waitForNonExistence(timeout: 5), "opens"); try shown(app.navigationBars["App Lock"], "where it was left")
    }
    /// The simulator's own face: set up, then shown the right one or a wrong one.
    private func face(_ name: String, _ state: UInt64? = nil) {
        if let state { var token: Int32 = 0; notify_register_check(name, &token); notify_set_state(token, state) }
        notify_post(name)
    }
    func testFaceIDOpensTheApp() throws {
        face("com.apple.BiometricKit.enrollmentChanged", 1); defer { face("com.apple.BiometricKit.enrollmentChanged", 0) }
        open(["-screen", "settings"])
        let phone = XCUIApplication(bundleIdentifier: "com.apple.springboard"), right = "com.apple.BiometricKit_Sim.pearl.match", wrong = "com.apple.BiometricKit_Sim.pearl.nomatch"
        try scrolled(to: button("App Lock"), "App Lock"); button("App Lock").tap(); let toggle = app.switches["Face ID"]; try shown(toggle, "Face ID")
        toggle.switches.firstMatch.tap()
        for name in ["Allow", "OK"] where phone.buttons[name].firstMatch.waitForExistence(timeout: 3) { phone.buttons[name].firstMatch.tap(); break }
        sleep(1); face(right); try shown(button("Lock,"), "the lock is on"); XCTAssertEqual(toggle.value as? String, "1"); write("face lock")
        button("Lock,").tap(); app.buttons["Immediately"].tap()
        XCUIDevice.shared.press(.home); sleep(2); app.activate(); sleep(2)
        try says("Kharchly is locked"); XCTAssertFalse(toggle.exists && toggle.isHittable, "covered while Face ID asks")
        face(wrong); sleep(2); try says("Kharchly is locked")
        for name in ["Try Face ID Again", "Try Again"] where phone.buttons[name].firstMatch.exists { phone.buttons[name].firstMatch.tap(); break }
        sleep(1); face(right)
        if !app.staticTexts["Kharchly is locked"].waitForNonExistence(timeout: 5) { write("still locked"); for e in phone.descendants(matching: .any).allElementsBoundByIndex.prefix(40) where !e.label.isEmpty { print("SEEN phone: \(e.elementType.rawValue) \(e.label.prefix(80))") }; XCTFail("the right face didn't open it") }
        try shown(toggle, "where it was left")
    }
    /// The real thing: the iPhone's question, a notification with the app closed, and what a tap on it opens.
    func testAReminderArrives() throws {
        open(["-screen", "bills", "-soon", "14"])
        let phone = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        try scrolled(to: app.buttons["Turn On"], "the offer"); try tapped(app.buttons["Turn On"], "Turn On")
        // Asked only the first time on each iPhone.
        if phone.buttons["Allow"].waitForExistence(timeout: 5) { phone.buttons["Allow"].tap() }
        XCTAssertTrue(app.buttons["Turn On"].waitForNonExistence(timeout: 5), "the offer goes")
        tab("Money").tap(); XCUIDevice.shared.press(.home)
        let banner = phone.descendants(matching: .any).matching(NSPredicate(format: "identifier == 'NotificationShortLookView' OR (label CONTAINS 'due' AND label CONTAINS[c] 'Kharchly,')")).firstMatch
        if !banner.waitForExistence(timeout: 30) { XCTFail("no reminder arrived"); for e in phone.descendants(matching: .any).allElementsBoundByIndex.prefix(60) where !e.label.isEmpty { print("SEEN phone: \(e.elementType.rawValue) \(e.label.prefix(80))") }; throw Stop() }
        print("SEEN reminder: \(banner.label)"); banner.tap()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10)); XCTAssertTrue(tab("Bills").waitForExistence(timeout: 5) && tab("Bills").isSelected, "the reminder opens Bills")
        tab("Home").tap(); app.buttons["Settings"].tap(); try shown(app.navigationBars["Settings"], "Settings"); try scrolled(to: app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Early reminder'")).firstMatch, "the choices"); try says("Next reminder:"); write("reminder settings")
    }
    /// Writes down what is on the screen and where, from one look at it.
    private func write(_ at: String) {
        func walk(_ s: XCUIElementSnapshot) {
            if !s.label.isEmpty { let f = s.frame; print("SEEN \(at): \(s.elementType.rawValue) \"\(s.label.prefix(60))\" x\(Int(f.minX))-\(Int(f.maxX)) y\(Int(f.minY))-\(Int(f.maxY))") }
            for c in s.children { walk(c) }
        }
        if let all = try? app.snapshot() { walk(all) }
    }
    /// Writes down where everything is, and what Apple's own check says about faint text and cut-off words.
    func testLookAtEveryScreen() throws {
        for (text, look) in [(nil, "dark"), ("UICTContentSizeCategoryXXXL", "light")] as [(String?, String)] {
            XCUIDevice.shared.appearance = look == "dark" ? .dark : .light
            for screen in ["home", "history", "bills", "money", "card", "settings", "add", "insights", "place", "cloud", "personalise", "layout", "receipts", "widgets"] {
                open(["-screen", screen, "-place", "friend:p3", "-receipts", Self.receipt], text: text)
                XCTAssertTrue(app.wait(for: .runningForeground, timeout: 10)); _ = app.staticTexts.firstMatch.waitForExistence(timeout: 8); sleep(1)
                let at = "\(screen) \(look) \(text == nil ? "standard" : "large")"
                write(at)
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
