import SwiftUI

@main
struct KharchlyApp: App {
    @State private var store: Store
    @State private var router: Router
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
            switch args.string(forKey: "screen") { case "history": r.tab = .history; case "settings": r.settings = true; case "bills": r.tab = .bills; case "money": r.tab = .money; case "card": r.tab = .money; r.places = ["c1"]; case "add": r.show(.expense(nil)); default: break }
            _router = State(initialValue: r)
            Notifier.shared.start(demo, r)
            return
        }
        #endif
        let store = Store(), router = Router()
        _store = State(initialValue: store); _router = State(initialValue: router)
        Notifier.shared.start(store, router) // before the app has finished opening, or a tapped reminder gets lost
    }
    var body: some Scene {
        WindowGroup {
            RootView().environment(store).environment(router).tint(Look.accent)
                .onAppear { store.open(); if store.status == .ready, store.data.settings.onboarded, store.data.settings.openToAdd, router.panel == nil, router.tab == .home { router.show(.expense(nil)) } }
                .onChange(of: phase) { if phase == .active { store.refresh() } }
                .onReceive(NotificationCenter.default.publisher(for: .NSCalendarDayChanged).receive(on: RunLoop.main)) { _ in store.refresh() }
        }
    }
}

/// The sheet that is open. Showing another one closes the first.
struct Panel: Identifiable {
    enum What {
        /// Quick Add, or an expense to change.
        case expense(Entry?)
        /// Logging the payment for a bill, the bill itself, and its form.
        case pay(Recurring), bill(String), billForm(Recurring?)
        case account(Account?, AccountKind), flow(Flow?, from: String?, to: String?)
    }
    let id = UUID(); var what: What
}

@MainActor @Observable
final class Router {
    enum Page: Hashable { case home, history, bills, money, add }
    var tab = Page.home
    var panel: Panel?
    func show(_ what: Panel.What) { panel = Panel(what: what) }
    /// Whether Settings is open, on top of Home.
    var settings = false
    /// The account open in Money.
    var places: [String] = []
    /// What History shows.
    var month: MonthKey?
    var category: String?
}
