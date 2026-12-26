import SwiftUI

@main
struct KharchlyApp: App {
    @State private var store: Store
    @State private var router: Router
    @State private var gate: Gate
    @State private var keeper: CloudKeeper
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
            switch args.string(forKey: "screen") { case "history": r.tab = .history; case "settings": r.page = .settings; case "insights": r.page = .insights; case "cloud": r.page = .cloud; case "bills": r.tab = .bills; case "money": r.tab = .money; case "card", "place": r.tab = .money; r.places = [args.string(forKey: "place") ?? "c1"]; case "goal": r.show(.goal(args.string(forKey: "place") ?? "")); case "category": r.show(.category(nil)); case "add": r.show(.expense(nil)); default: break }
            _router = State(initialValue: r)
            _gate = State(initialValue: Gate(demo)); _keeper = State(initialValue: CloudKeeper(demo))
            Notifier.shared.start(demo, r)
            return
        }
        #endif
        let store = Store(), router = Router()
        _store = State(initialValue: store); _router = State(initialValue: router)
        _gate = State(initialValue: Gate(store)); _keeper = State(initialValue: CloudKeeper(store))
        Notifier.shared.start(store, router) // before the app has finished opening, or a tapped reminder gets lost
    }
    var body: some Scene {
        WindowGroup {
            RootView().environment(store).environment(router).environment(gate).environment(keeper).tint(Look.accent)
                .onAppear { store.open(); gate.opened(); if store.status == .ready, store.data.settings.onboarded, store.data.settings.openToAdd, router.panel == nil, router.tab == .home { router.show(.expense(nil)) } }
                .onChange(of: phase) {
                    gate.changed(to: phase)
                    if phase == .active { Clock.forget(); store.refresh() }
                    if phase != .inactive { Task { await keeper.auto() } }
                }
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
        case account(Account?, AccountKind), flow(Flow?, from: String?, to: String?, friend: String? = nil)
        /// A new expense with a friend: one you paid and share, or one they paid for you.
        case shared(String, theyPaid: Bool), person(Person?)
        case goal(String), goalForm(Goal?), category(Category?)
    }
    let id = UUID(); var what: What
}

@MainActor @Observable
final class Router {
    enum Page: Hashable { case home, history, bills, money, add }
    var tab = Page.home
    var panel: Panel?
    func show(_ what: Panel.What) { panel = Panel(what: what) }
    /// What is open on top of Home.
    enum Over: String, Hashable, Identifiable { case settings, insights, cloud; var id: String { rawValue } }
    var page: Over?
    /// What is open in Money: an account, or "friend:" and a friend.
    var places: [String] = []
    /// What History shows.
    var month: MonthKey?
    var category: String?
}
