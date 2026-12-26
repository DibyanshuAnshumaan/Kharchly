import SwiftUI
import UniformTypeIdentifiers

struct SettingsView: View {
    @Environment(Store.self) private var store
    @State private var budgeting = false
    @State private var importing = false
    @State private var backup: BackupFile?
    private var version: String { Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "" }

    var body: some View {
        let budget = Budget.amount(store.data.settings.budgets, in: Dates.month(store.today))
        Form {
            Group {
            Section("Budget") {
                Button { budgeting = true } label: { LabeledContent("Monthly budget", value: budget.map(Money.inr) ?? "Not set") }.foregroundStyle(.primary)
                Toggle(isOn: setting(\.holdBills)) { Text("Hold back upcoming bills"); Text("Bills still due this month don't count as safe to spend") }
            }
            Section { NavigationLink { CategoriesView() } label: { LabeledContent("Categories and limits", value: "\(store.data.activeCategories.count)") } }
            Section("Quick Add") {
                Toggle("Open with Quick Add", isOn: setting(\.openToAdd))
                Toggle("Suggest past expenses", isOn: setting(\.remember))
            }
            ReminderSection()
            Section("Appearance") {
                Picker("Appearance", selection: setting(\.theme)) { Text("Automatic").tag("system"); Text("Light").tag("light"); Text("Dark").tag("dark") }.pickerStyle(.segmented).labelsHidden()
            }
            Section {
                NavigationLink { LockSettings() } label: { LabeledContent("App Lock", value: store.data.settings.lock.map { [$0.face ? Gate.name ?? "Face ID" : nil, $0.pin == nil ? nil : "PIN"].compactMap { $0 }.joined(separator: ", ") } ?? "Off") }
                NavigationLink { CloudView() } label: { LabeledContent("Cloud Backup", value: store.data.settings.cloud == nil ? "Off" : "On") }
            } header: { Text("Safety") }
            Section {
                Button("Export Backup", systemImage: "square.and.arrow.up") { do { backup = BackupFile(data: try Backup.make(store.data)) } catch { store.failure = "Couldn't make the backup. \(error.localizedDescription)" } }
                Button("Import Backup", systemImage: "square.and.arrow.down") { importing = true }
                NavigationLink("How Your Data Is Handled") { PrivacyView() }
            } header: { Text("Your data") } footer: { Text("Your data lives on this iPhone, and deleting the app deletes it. These files open in the web app too. They aren't encrypted, so keep them somewhere private.") }
            Section {} footer: {
                Text("Kharchly \(version) made with Love and Claude").frame(maxWidth: .infinity).padding(.top, 10)
            }
            }
            .listRowBackground(Look.card)
        }
        .kharchlyPage()
        .navigationTitle("Settings")
        .sheet(isPresented: $budgeting) { BudgetSheet() }
        .modifier(BackupImporter(isPresented: $importing))
        .fileExporter(isPresented: .init(get: { backup != nil }, set: { if !$0 { backup = nil } }), document: backup, contentType: .json, defaultFilename: "Kharchly backup \(store.today)") { result in
            backup = nil
            switch result {
            case .success: store.commit { $0.settings["lastBackupAt"] = .int(Store.stamp()) }; store.notice = .init(text: "Backup saved")
            case .failure(let error): store.failure = "Couldn't save the backup. \(error.localizedDescription)"
            }
        }
    }
    private func setting<T>(_ path: WritableKeyPath<Settings, T>) -> Binding<T> { Binding { store.data.settings[keyPath: path] } set: { v in store.commit { $0.settings[keyPath: path] = v } } }
}

struct BackupFile: FileDocument {
    static let readableContentTypes = [UTType.json]
    var data: Data
    init(data: Data) { self.data = data }
    init(configuration: ReadConfiguration) throws { data = configuration.file.regularFileContents ?? Data() }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper { FileWrapper(regularFileWithContents: data) }
}

/// Lets the person choose a backup, checks all of it, and asks before replacing anything.
struct BackupImporter: ViewModifier {
    @Environment(Store.self) private var store
    @Binding var isPresented: Bool
    @State private var found: AppData?
    @State private var problem: String?
    func body(content: Content) -> some View {
        content
            .fileImporter(isPresented: $isPresented, allowedContentTypes: [.json]) { result in
                do {
                    let url = try result.get(), allowed = url.startAccessingSecurityScopedResource()
                    defer { if allowed { url.stopAccessingSecurityScopedResource() } }
                    let backup = try Backup.read(Data(contentsOf: url))
                    if store.data.entries.isEmpty { store.restore(backup) } else { found = backup }
                } catch { problem = error.localizedDescription }
            }
            .alert("Replace everything?", isPresented: .init(get: { found != nil }, set: { if !$0 { found = nil } }), presenting: found) { backup in
                Button("Replace", role: .destructive) { store.restore(backup) }
                Button("Cancel", role: .cancel) {}
            } message: { backup in Text("This backup has \(backup.entries.count) expenses. Importing it replaces the \(store.data.entries.count) now on this iPhone, along with your settings.") }
            .alert("Couldn't import", isPresented: .init(get: { problem != nil }, set: { if !$0 { problem = nil } })) { Button("OK") {} } message: { Text(problem ?? "") }
    }
}
