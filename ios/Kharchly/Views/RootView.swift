import SwiftUI

struct RootView: View {
    @Environment(Store.self) private var store
    @Environment(Router.self) private var router
    var body: some View {
        @Bindable var store = store
        @Bindable var router = router
        Group {
            switch store.status {
            case .loading: Look.page.ignoresSafeArea()
            case .broken: BrokenView()
            case .ready:
                if store.data.settings.onboarded {
                    TabView(selection: $router.tab) {
                        Tab("Home", systemImage: "house", value: Router.Page.home) { HomeView() }
                        Tab("History", systemImage: "clock", value: Router.Page.history) { HistoryView() }
                        Tab("Settings", systemImage: "gearshape", value: Router.Page.settings) { SettingsView() }
                    }
                    .tabBarMinimizeBehavior(.onScrollDown)
                } else { WelcomeView() }
            }
        }
        .preferredColorScheme(store.data.settings.theme == "dark" ? .dark : store.data.settings.theme == "light" ? .light : nil)
        .sheet(item: $router.editor) { ExpenseView(entry: $0.entry) }
        .alert("Not saved", isPresented: .init(get: { store.failure != nil }, set: { if !$0 { store.failure = nil } })) { Button("OK") {} } message: { Text(store.failure ?? "") }
    }
}

/// The + button, and the short message above it after something was saved. Sits just above the tab bar.
struct BottomControls: ViewModifier {
    @Environment(Store.self) private var store
    @Environment(Router.self) private var router
    func body(content: Content) -> some View {
        content.safeAreaInset(edge: .bottom, alignment: .trailing, spacing: 0) {
            HStack(alignment: .bottom, spacing: 12) {
                if let notice = store.notice {
                    HStack(spacing: 10) {
                        Text(notice.text).font(.subheadline)
                        if let undo = notice.undo { Button("Undo") { store.notice = nil; undo() }.font(.subheadline.weight(.semibold)).frame(minHeight: 44) }
                    }
                    .padding(.horizontal, 18).frame(minHeight: 48).glassEffect(.regular, in: .rect(cornerRadius: 24))
                    .transition(.opacity)
                    .task(id: notice.id) { try? await Task.sleep(for: .seconds(notice.undo == nil ? 4 : 6)); if !Task.isCancelled, store.notice?.id == notice.id { store.notice = nil } }
                    .onAppear { AccessibilityNotification.Announcement(notice.text).post() }
                }
                Spacer(minLength: 0)
                Button { router.editor = Editor() } label: { Image(systemName: "plus").font(.title2.weight(.semibold)).frame(width: 40, height: 40) }
                    .buttonStyle(.glassProminent).buttonBorderShape(.circle).accessibilityLabel("Add expense")
            }
            .padding(.horizontal, 18).padding(.bottom, 10)
            .animation(.snappy(duration: 0.2), value: store.notice?.id)
        }
    }
}

struct WelcomeView: View {
    @Environment(Store.self) private var store
    @State private var budgeting = false
    @State private var importing = false
    var body: some View {
        let budget = Budget.amount(store.data.settings.budgets, in: Dates.month(store.today))
        NavigationStack {
            List {
                Section { Button { importing = true } label: { Label("Import a Kharchly backup", systemImage: "square.and.arrow.down") } } footer: { Text("In the web app, open Settings and tap Export Backup. Save the file, then choose it here.") }
                Section { Button { budgeting = true } label: { LabeledContent("Monthly budget", value: budget.map(Money.inr) ?? "Not set") }.foregroundStyle(.primary) } header: { Text("Or start fresh") } footer: { Text("The most you want to spend in a month, including rent and bills.") }
                Section { Text("This is an early version. Keep your real expenses in the web app until this one has everything.").font(.subheadline).foregroundStyle(.secondary) }
            }
            .navigationTitle("Welcome to Kharchly")
            .safeAreaInset(edge: .bottom) {
                Button { store.commit { $0.settings.onboarded = true } } label: { Text("Start").fontWeight(.semibold).frame(maxWidth: .infinity, minHeight: 36) }.buttonStyle(.glassProminent).padding(20)
            }
        }
        .sheet(isPresented: $budgeting) { BudgetSheet() }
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
