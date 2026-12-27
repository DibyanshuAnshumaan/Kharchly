import SwiftUI

struct RootView: View {
    @Environment(Store.self) private var store
    @Environment(Router.self) private var router
    var body: some View {
        @Bindable var router = router
        Group {
            switch store.status {
            case .loading: Look.page.ignoresSafeArea()
            case .broken: BrokenView()
            case .ready: if store.frame.onboarded { Tabs().overlay(alignment: .bottom) { Toast().padding(.horizontal, 18).padding(.bottom, 74) } } else { WelcomeView() }
            }
        }
        .preferredColorScheme(store.frame.theme == "dark" ? .dark : store.frame.theme == "light" ? .light : nil)
        .sheet(item: $router.panel, onDismiss: Picture.tidy) { panel in
            switch panel.what {
            case .expense(let entry): ExpenseView(entry: entry)
            case .picture: ExpenseView(scanning: true)
            case .pay(let rule): ExpenseView(bill: rule)
            case .bill(let id): BillSheet(id: id)
            case .billForm(let rule): BillForm(rule: rule)
            case .account(let account, let kind): AccountForm(account: account, kind: kind)
            case .flow(let flow, let from, let to, let friend): FlowView(flow: flow, from: from, to: to, friend: friend)
            case .shared(let friend, let theyPaid): ExpenseView(friend: friend, theyPaid: theyPaid)
            case .person(let person): PersonForm(person: person)
            case .goal(let id): GoalSheet(id: id)
            case .goalForm(let goal): GoalForm(goal: goal)
            case .category(let category): CategoryForm(category: category)
            }
        }
        .alert("Not saved", isPresented: .init(get: { store.failure != nil }, set: { if !$0 { store.failure = nil } })) { Button("OK") {} } message: { Text(store.failure ?? "") }
        .modifier(Dressed(text: store.frame.text))
    }
}

/// The four pages and the +. On its own, so that opening a sheet or saving something doesn't go through all of them.
private struct Tabs: View {
    @Environment(Router.self) private var router
    @Environment(\.accessibilityVoiceOverEnabled) private var spoken
    @Environment(\.accessibilitySwitchControlEnabled) private var switched
    var body: some View {
        // The + isn't a place to go to, so its page is never opened. Going there and back would lay out two pages for nothing.
        TabView(selection: Binding { router.tab } set: { if $0 == .add { router.show(.expense(nil)) } else { router.tab = $0 } }) {
            Tab("Home", systemImage: "house", value: Router.Page.home) { HomeView() }
            Tab("History", systemImage: "clock", value: Router.Page.history) { HistoryView() }
            Tab("Bills", systemImage: "calendar", value: Router.Page.bills) { BillsView() }
            Tab("Money", systemImage: "wallet.bifold", value: Router.Page.money) { MoneyView() }
            // Apart from the others, as its own round button.
            Tab("Add expense", systemImage: "plus", value: Router.Page.add, role: .apart) { Look.page.ignoresSafeArea().onAppear { router.tab = .add } }.accessibilityLabel("Add expense")
        }
        // On iOS 27 a shrunken bar hides the + from VoiceOver and Switch Control, so with those it stays whole. Changing its shape during a scroll also takes the most work.
        .tabBarMinimizeBehavior(spoken || switched || Tone.shared.light ? .never : .onScrollDown)
        .onChange(of: router.tab) { old, new in if new == .add { router.tab = old == .add ? .home : old; if router.panel == nil { router.show(.expense(nil)) } } } // should the bar go there after all
    }
}

/// The short message after something was saved or deleted. Sits just above the tab bar.
struct Toast: View {
    @Environment(Store.self) private var store
    var body: some View {
        let light = Tone.shared.light
        ZStack {
            if let notice = store.notice {
                HStack(spacing: 14) {
                    Text(notice.text).font(.subheadline)
                    if let undo = notice.undo { TextButton(title: notice.button) { store.notice = nil; undo() }.font(.subheadline.weight(.semibold)) }
                }
                .padding(.horizontal, 20).frame(minHeight: 48)
                .background { if light { RoundedRectangle(cornerRadius: 24).fill(Look.card).strokeBorder(Look.second.opacity(0.35), lineWidth: 1) } }
                .glassEffect(light ? .identity : .regular, in: .rect(cornerRadius: 24))
                .transition(.opacity)
                .task(id: notice.id) { try? await Task.sleep(for: .seconds(notice.undo == nil ? 4 : 6)); if !Task.isCancelled, store.notice?.id == notice.id { store.notice = nil } }
                .onAppear { AccessibilityNotification.Announcement(notice.text).post() }
            }
        }
        .animation(light ? nil : .snappy(duration: 0.2), value: store.notice?.id)
    }
}

struct WelcomeView: View {
    @Environment(Store.self) private var store
    @Environment(Router.self) private var router
    @State private var budgeting = false
    @State private var importing = false
    @State private var restoring = false
    var body: some View {
        let budget = Budget.amount(store.data.settings.budgets, in: Dates.month(store.today))
        NavigationStack {
            List {
                Section {
                    Button { importing = true } label: { Label("Import a Kharchly backup", systemImage: "square.and.arrow.down") }
                    Button { restoring = true } label: { Label("I have a recovery code", systemImage: "key") }
                } header: { Text("Used Kharchly before?") } footer: { Text("In the web app, open Settings and tap Export Backup. Save the file, then choose it here. If you use Cloud Backup, its recovery code does the same.") }
                Section { Button { budgeting = true } label: { LabeledContent("Monthly budget", value: budget.map(Money.inr) ?? "Not set") }.foregroundStyle(.primary) } header: { Text("Or start fresh") } footer: { Text("The most you want to spend in a month, including rent and bills.") }
                Section {
                    ForEach(store.data.activeAccounts) { a in Button { router.show(.account(a, a.kind ?? .savings)) } label: { LabeledContent(a.name, value: a.kind?.label ?? "Account") }.foregroundStyle(.primary) }
                    Button("Add Account", systemImage: "plus") { router.show(.account(nil, .savings)) }
                } header: { Text("Bank accounts") } footer: { Text("Use any name you like, such as the bank's. Never enter an account number. You can skip this and add them later.") }
            }
            .kharchlyPage()
            .navigationTitle("Welcome to Kharchly")
            .safeAreaInset(edge: .bottom) {
                MainButton(title: "Start") { store.commit { $0.settings.onboarded = true } }.padding(20)
            }
        }
        .sheet(isPresented: $budgeting) { BudgetSheet() }
        .sheet(isPresented: $restoring) { RestoreSheet() }
        .modifier(BackupImporter(isPresented: $importing))
    }
}

/// The saved file can't be read. Nothing is written over it.
struct BrokenView: View {
    @Environment(Store.self) private var store
    @State private var asking = false
    var body: some View {
        ContentUnavailableView {
            Label("Can't read your data", systemImage: "exclamationmark.triangle")
        } description: { Text("Nothing has been deleted. Save the file first, so it can be repaired.") } actions: {
            ShareLink("Save the File", item: store.file).buttonStyle(.borderedProminent)
            Button("Start Again") { asking = true }
        }
        .confirmationDialog("Start with an empty app?", isPresented: $asking, titleVisibility: .visible) { Button("Start Again", role: .destructive) { store.startAgain() } } message: { Text("The old file stays on this iPhone, under another name.") }
    }
}

private extension TabRole {
    /// The tab that stands apart. Up to iOS 26 that is the search one, and from iOS 27 there is a role for it.
    static var apart: TabRole {
        #if compiler(>=6.4)
        if #available(iOS 27, *) { return .prominent }
        #endif
        return .search
    }
}
