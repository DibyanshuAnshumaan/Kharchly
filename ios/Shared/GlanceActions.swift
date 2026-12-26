import AppIntents
import WidgetKit

/// Where a tap outside the app leads. The app fills this in as it starts.
@MainActor enum Door { static var open: ((String) -> Void)? }

/// One tap on a usual expense in a widget.
struct AddUsual: AppIntent {
    static let title: LocalizedStringResource = "Add a Usual Expense"
    static let isDiscoverable = false
    @Parameter(title: "Expense") var key: String
    init() {}
    init(_ key: String) { self.key = key }
    func perform() async throws -> some IntentResult { Shelf.add(key); WidgetCenter.shared.reloadAllTimelines(); return .result() }
}
struct TakeBack: AppIntent {
    static let title: LocalizedStringResource = "Take Back an Expense"
    static let isDiscoverable = false
    @Parameter(title: "Expense") var id: String
    init() {}
    init(_ id: String) { self.id = id }
    func perform() async throws -> some IntentResult { Shelf.takeBack(id); WidgetCenter.shared.reloadAllTimelines(); return .result() }
}
/// Opens the app on Quick Add. For Control Centre, the Action button, Siri and Shortcuts.
struct OpenQuickAdd: AppIntent {
    static let title: LocalizedStringResource = "Open Quick Add"
    static let description = IntentDescription("Opens Kharchly, ready for a new expense.")
    static let openAppWhenRun = true
    @MainActor func perform() async throws -> some IntentResult { Door.open?("add"); return .result() }
}
