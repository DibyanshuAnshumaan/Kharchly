import SwiftUI

@main
struct KharchlyApp: App {
    @State private var store: Store
    @State private var router = Router()
    @Environment(\.scenePhase) private var phase

    init() {
        #if DEBUG
        // For the automatic pictures: open a made-up backup on a fixed day, in a throwaway place.
        let args = UserDefaults.standard
        if let path = args.string(forKey: "load"), let day = args.string(forKey: "day") {
            let demo = Store(file: URL.temporaryDirectory.appending(path: "\(UUID().uuidString).json"), day: day)
            demo.open()
            if let backup = try? Backup.read(Data(contentsOf: URL(filePath: path))) { demo.restore(backup); demo.notice = nil }
            _store = State(initialValue: demo)
            let r = Router()
            switch args.string(forKey: "screen") { case "history": r.tab = .history; case "settings": r.tab = .settings; case "add": r.editor = Editor(); default: break }
            _router = State(initialValue: r)
            return
        }
        #endif
        _store = State(initialValue: Store())
    }
    var body: some Scene {
        WindowGroup {
            RootView().environment(store).environment(router).tint(Look.accent)
                .onAppear { store.open(); if store.status == .ready, store.data.settings.onboarded, store.data.settings.openToAdd, router.editor == nil { router.editor = Editor() } }
                .onChange(of: phase) { if phase == .active { store.refresh() } }
                .onReceive(NotificationCenter.default.publisher(for: .NSCalendarDayChanged).receive(on: RunLoop.main)) { _ in store.refresh() }
        }
    }
}

/// What the Quick Add sheet is open for: a new expense, or an old one to change.
struct Editor: Identifiable { let id = UUID(); var entry: Entry? }

@MainActor @Observable
final class Router {
    enum Page: Hashable { case home, history, settings, add }
    var tab = Page.home
    var editor: Editor?
    /// What History shows.
    var month: MonthKey?
    var category: String?
}
