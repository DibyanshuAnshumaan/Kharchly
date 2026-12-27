import SwiftUI

@main
struct KharchlyApp: App {
    @State private var store: Store
    @State private var router: Router
    @State private var gate: Gate
    @State private var keeper: CloudKeeper
    @UIApplicationDelegateAdaptor private var delegate: Delegate
    @Environment(\.scenePhase) private var phase

    init() {
        Power.watch()
        #if DEBUG
        // For the automatic pictures: open a made-up backup on a fixed day, in a throwaway place.
        let args = UserDefaults.standard
        if let path = args.string(forKey: "load"), let day = args.string(forKey: "day") {
            let demo = Store(file: URL.temporaryDirectory.appending(path: "\(UUID().uuidString).json"), day: day)
            demo.open()
            if let backup = try? Backup.read(Data(contentsOf: URL(filePath: path))) { demo.restore(backup); demo.notice = nil }
            _store = State(initialValue: demo)
            let r = Router()
            switch args.string(forKey: "screen") { case "history": r.tab = .history; case "settings": r.page = .settings; case "insights": r.page = .insights; case "cloud": r.page = .cloud; case "bills": r.tab = .bills; case "money": r.tab = .money; case "card", "place": r.tab = .money; r.places = [args.string(forKey: "place") ?? "c1"]; case "goal": r.show(.goal(args.string(forKey: "place") ?? "")); case "category": r.show(.category(nil)); case "add": r.show(.expense(nil)); case .some(let name): r.page = Router.Over(rawValue: name); default: break }
            if let sample = args.string(forKey: "receipts") { Self.sample(sample, demo) }
            _router = State(initialValue: r)
            _gate = State(initialValue: Gate(demo)); _keeper = State(initialValue: CloudKeeper(demo))
            Notifier.shared.start(demo, r); WidgetKeeper.shared.start(demo)
            Door.open = { r.enter($0) }
            if let path = args.string(forKey: "meter") { Meter.start(path) }
            if let choice = args.string(forKey: "effects").flatMap(Effects.init) { demo.commit { $0.settings.effects = choice } }
            return
        }
        #endif
        let store = Store(), router = Router()
        _store = State(initialValue: store); _router = State(initialValue: router)
        _gate = State(initialValue: Gate(store)); _keeper = State(initialValue: CloudKeeper(store))
        WidgetKeeper.shared.start(store)
        Door.open = { router.enter($0) }
        Notifier.shared.start(store, router) // before the app has finished opening, or a tapped reminder gets lost
    }
    var body: some Scene {
        WindowGroup {
            RootView().environment(store).environment(router).environment(gate).environment(keeper)
                .onAppear(perform: begin)
                .onOpenURL { if $0.scheme == "kharchly", let what = $0.host() { router.enter(what) } } // from a widget
                .onChange(of: phase) {
                    gate.changed(to: phase)
                    if phase == .active { Clock.forget(); store.refresh(); WidgetKeeper.shared.collect() }
                    if phase != .inactive { Task { await keeper.auto() } }
                    // What was deleted goes for good, unless Undo is still on the screen.
                    if phase == .background, store.notice?.undo == nil { store.receipts.sweep() }
                    if phase != .active { WidgetKeeper.shared.hurry() }
                }
                .onReceive(NotificationCenter.default.publisher(for: .NSCalendarDayChanged).receive(on: RunLoop.main)) { _ in store.refresh() }
        }
    }
    private func begin() {
        store.open(); gate.opened(); WidgetKeeper.shared.collect()
        Picture.tidy(); try? FileManager.default.removeItem(at: Workbook.folder)
        Task { await store.receipts.open() }
        if store.status == .ready, !store.data.settings.onboarded { router.panel = nil } // first the welcome page
        if store.status == .ready, store.data.settings.onboarded, store.data.settings.openToAdd, router.panel == nil, router.tab == .home, router.page == nil { router.show(.expense(nil)) }
    }
    #if DEBUG
    /// Puts a made-up receipt on the latest expenses, for pictures and tests.
    private static func sample(_ path: String, _ store: Store) {
        for e in store.data.entries.newestFirst.prefix(2) { if let image = try? Picture.image(Data(contentsOf: URL(filePath: path))), let url = try? Picture.keep(image) { store.receipts.set([url], for: e.id) } }
    }
    #endif
}

/// The sheet that is open. Showing another one closes the first.
struct Panel: Identifiable {
    enum What {
        /// Quick Add, or an expense to change. `picture` opens on choosing one.
        case expense(Entry?), picture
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
    enum Over: String, Hashable, Identifiable { case settings, insights, cloud, layout, personalise, receipts, widgets, categories, recurring; var id: String { rawValue } }
    var page: Over?
    /// What is open in Money: an account, or "friend:" and a friend.
    var places: [String] = []
    /// What History shows.
    var month: MonthKey?
    var category: String?
    /// Where something outside the app leads: a widget, the app's icon, Siri.
    func enter(_ what: String) {
        switch what {
        case "add": show(.expense(nil))
        case "picture": show(.picture)
        case "bills": panel = nil; tab = .bills
        default: panel = nil; page = nil; tab = .home
        }
    }
}

/// Answers a tap on Add Expense when the app's icon is held.
final class Delegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        application.shortcutItems = [
            UIApplicationShortcutItem(type: "add", localizedTitle: "Add Expense", localizedSubtitle: nil, icon: UIApplicationShortcutIcon(systemImageName: "plus")),
            UIApplicationShortcutItem(type: "picture", localizedTitle: "Add from a Screenshot", localizedSubtitle: nil, icon: UIApplicationShortcutIcon(systemImageName: "photo")),
        ]
        return true
    }
    func application(_ application: UIApplication, configurationForConnecting session: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        if let item = options.shortcutItem { Door.open?(item.type) }
        let made = UISceneConfiguration(name: nil, sessionRole: session.role); made.delegateClass = SceneDelegate.self
        return made
    }
}
final class SceneDelegate: NSObject, UIWindowSceneDelegate {
    func windowScene(_ scene: UIWindowScene, performActionFor item: UIApplicationShortcutItem, completionHandler done: @escaping (Bool) -> Void) { Door.open?(item.type); done(true) }
}
