import SwiftUI
import UniformTypeIdentifiers

struct SettingsView: View {
    @Environment(Store.self) private var store
    @Environment(CloudKeeper.self) private var keeper
    @State private var budgeting = false
    @State private var importing = false
    @State private var exporting = false
    @State private var backup: BackupFile?
    private var version: String { Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "" }

    var body: some View {
        let s = store.data.settings, budget = Budget.amount(s.budgets, in: Dates.month(store.today)), pictures = store.receipts.count
        Form {
            Group {
            Section("Budget") {
                Button { budgeting = true } label: { LabeledContent("Monthly budget", value: budget.map(Money.inr) ?? "Not set") }.foregroundStyle(.primary)
                NavigationLink { RuleList() } label: { LabeledContent("Recurring expenses", value: store.data.recurring.isEmpty ? "None" : "\(store.data.recurring.count)") }
                NavigationLink("Categories and Limits") { CategoriesView() }
                Toggle(isOn: store.setting(\.holdBills)) { Text("Hold back upcoming bills"); Text("Bills still due this month don't count as safe to spend") }
            }
            Section {
                NavigationLink { PersonaliseView() } label: { two("Personalise", "Colour, text size, Home, clock") }
                NavigationLink { WidgetsView() } label: { two("Widgets", "On your Home and Lock Screen") }
            }
            ReminderSection()
            Section("Privacy") {
                NavigationLink { LockSettings() } label: { LabeledContent("App Lock", value: s.lock.map { [$0.face ? Gate.name ?? "Face ID" : nil, $0.pin == nil ? nil : "PIN"].compactMap { $0 }.joined(separator: ", ") } ?? "Off") }
                NavigationLink("How Your Data Is Handled") { PrivacyView() }
            }
            Section {
                NavigationLink { CloudView() } label: { LabeledContent("Cloud Backup") { if keeper.trouble != nil, s.cloud?.isLate(store.today) == true { Text("Not working").foregroundStyle(Look.warn) } else { Text(s.cloud.map { [1: "Daily", 7: "Weekly", 14: "Every 14 days"][$0.every] ?? "On" } ?? "Off") } } }
                NavigationLink { ReceiptsView() } label: { LabeledContent("Receipts", value: pictures == 0 ? "None" : "\(pictures)") }
                Button { exporting = true } label: { LabeledContent { Text("Month or year") } label: { Label("Export to Excel", systemImage: "tablecells") } }
                Button { do { backup = BackupFile(data: try Backup.make(store.data)) } catch { store.failure = "Couldn't make the backup. \(error.localizedDescription)" } } label: { LabeledContent { Text(s.lastBackup.map { "Last \(Dates.short(Dates.today(Date(timeIntervalSince1970: Double($0) / 1000)), today: store.today))" } ?? "Never") } label: { Label("Export Backup", systemImage: "square.and.arrow.up") } }
                Button("Import Backup", systemImage: "square.and.arrow.down") { importing = true }
            } header: { Text("Your data") } footer: { Text("Your data lives on this iPhone, and deleting the app deletes it. A backup file opens in the web app too. It isn't encrypted and has no receipts in it, so keep it somewhere private.") }
            Section {} footer: {
                Text("Kharchly \(version) made with Love and Claude").frame(maxWidth: .infinity).padding(.top, 10)
            }
            }
            .listRowBackground(Look.card)
        }
        .kharchlyPage()
        .navigationTitle("Settings")
        .sheet(isPresented: $budgeting) { BudgetSheet() }
        .sheet(isPresented: $exporting) { ExcelSheet() }
        .modifier(BackupImporter(isPresented: $importing))
        .fileExporter(isPresented: .init(get: { backup != nil }, set: { if !$0 { backup = nil } }), document: backup, contentType: .json, defaultFilename: "Kharchly backup \(store.today)") { result in
            backup = nil
            switch result {
            case .success: store.commit { $0.settings.lastBackup = Store.stamp() }; store.notice = .init(text: "Backup saved")
            case .failure(let error): store.failure = "Couldn't save the backup. \(error.localizedDescription)"
            }
        }
    }
    private func two(_ title: String, _ detail: String) -> some View { VStack(alignment: .leading, spacing: 1) { Text(title); Text(detail).font(.subheadline).foregroundStyle(Look.second) } }
}
extension Store {
    /// One setting, for a switch or a picker.
    func setting<T>(_ path: WritableKeyPath<Settings, T>) -> Binding<T> { Binding { self.data.settings[keyPath: path] } set: { v in self.commit { $0.settings[keyPath: path] = v } } }
}

// ---------- personalise ----------
struct PersonaliseView: View {
    @Environment(Store.self) private var store
    var body: some View {
        let s = store.data.settings, shown = s.home.filter(\.on).count
        Form {
            Group {
                Section("Appearance") {
                    Picker("Appearance", selection: store.setting(\.theme)) { Text("Automatic").tag("system"); Text("Light").tag("light"); Text("Dark").tag("dark") }.pickerStyle(.segmented).labelsHidden()
                    HStack(spacing: 0) {
                        ForEach(Accent.allCases) { a in
                            let on = a == s.accent
                            Button { store.commit { $0.settings.accent = a } } label: { Circle().fill(a.color).frame(width: 30, height: 30).overlay { if on { Circle().strokeBorder(.primary, lineWidth: 2).frame(width: 40, height: 40) } }.frame(maxWidth: .infinity, minHeight: 46).contentShape(.rect) }
                                .buttonStyle(.plain).accessibilityLabel(a.label).accessibilityAddTraits(on ? .isSelected : [])
                        }
                    }
                }
                Section { Picker("Effects", selection: store.setting(\.effects)) { ForEach(Effects.allCases) { Text($0.label).tag($0) } }.pickerStyle(.segmented).labelsHidden() } header: { Text("Effects") } footer: { Text(about(s.effects)) }
                Section { Picker("Text size", selection: store.setting(\.text)) { ForEach(TextSize.allCases) { Text($0.label).tag($0) } } } footer: { Text("Automatic follows your iPhone.") }
                Section("Home") {
                    NavigationLink { HomeLayoutView() } label: { LabeledContent("Home Screen", value: "\(shown) \(shown == 1 ? "section" : "sections")") }
                }
                Section("Quick Add") {
                    Toggle(isOn: store.setting(\.openToAdd)) { Text("Open with Quick Add"); Text("Start on the number pad every time") }
                    Toggle(isOn: store.setting(\.remember)) { Text("Suggest past expenses"); Text("Add them again with one tap") }
                    Toggle("Vibrate on number keys", isOn: store.setting(\.buzz))
                }
                Section("Clock") { Picker("Clock", selection: store.setting(\.hours)) { Text("Automatic").tag(Tone.Hours.auto); Text("20:30").tag(Tone.Hours.h24); Text("8:30 pm").tag(Tone.Hours.h12) }.pickerStyle(.segmented).labelsHidden() }
            }
            .listRowBackground(Look.card)
        }
        .kharchlyPage().navigationTitle("Personalise").navigationBarTitleDisplayMode(.inline)
    }
    private func about(_ e: Effects) -> String {
        switch e {
        case .auto: "Glass, soft light and movement. Automatic is using \(Tone.shared.light ? "Light" : "Full") now, and switches to Light in Low Power Mode or when your iPhone is hot."
        case .full: "Glass, soft light and movement, even in Low Power Mode. Choose Light if Kharchly feels slow."
        case .light: "Plain surfaces and little movement. Quickest, and easy on the battery."
        }
    }
}
/// What Home shows, in which order, and the number at its top.
struct HomeLayoutView: View {
    @Environment(Store.self) private var store
    var body: some View {
        let s = store.data.settings, home = s.home
        List {
            Group {
                Section { Picker("Number at the top", selection: store.setting(\.hero)) { ForEach(Hero.allCases) { Text($0.label).tag($0) } }.pickerStyle(.segmented).labelsHidden() } header: { Text("Number at the top") } footer: { Text(s.hero.about) }
                Section {
                    ForEach(home) { row in Toggle(row.id.label, isOn: Binding { row.on } set: { on in store.commit { d in d.settings.home = home.map { $0.id == row.id ? HomeRow(id: $0.id, on: on) : $0 } } }).deleteDisabled(true) }
                        .onMove { from, to in var rows = home; rows.move(fromOffsets: from, toOffset: to); store.commit { $0.settings.home = rows } }
                } header: { Text("Below it") } footer: { Text("Drag the handles to change the order. A section with nothing to show stays hidden.") }
                if s.hero != .safe || home != HomeRow.standard { Section { Button("Back to Standard") { store.commit { $0.settings.home = HomeRow.standard; $0.settings.hero = .safe } } } }
            }
            .listRowBackground(Look.card)
        }
        .environment(\.editMode, .constant(.active)) // shows the handles
        .kharchlyPage().navigationTitle("Home Screen").navigationBarTitleDisplayMode(.inline)
    }
}

// ---------- export to Excel ----------
/// Picks a month or a year, says what's in it, and hands over the spreadsheet.
struct ExcelSheet: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var year = false
    @State private var picked: MonthKey?
    var body: some View {
        let now = Dates.month(store.today), first = store.index.first ?? now, month = picked ?? now, span = year ? String(month.prefix(4)) : month
        let n = Excel.count(store.data.entries, in: span), step = year ? 12 : 1, edge = { (m: MonthKey) in year ? String(m.prefix(4)) : m }
        NavigationStack {
            VStack(spacing: 16) {
                Picker("How much to export", selection: $year) { Text("One month").tag(false); Text("Whole year").tag(true) }.pickerStyle(.segmented).labelsHidden()
                HStack {
                    arrow("chevron.left", "Earlier") { picked = max(first, Dates.shift(month, -step)) }.disabled(span <= edge(first))
                    Spacer(minLength: 0)
                    VStack(spacing: 2) { Text(Excel.label(span)).font(.title3.bold()); Text(n == 0 ? "No expenses" : "\(n) \(n == 1 ? "expense" : "expenses")").font(.subheadline).foregroundStyle(Look.second) }.accessibilityElement(children: .combine)
                    Spacer(minLength: 0)
                    arrow("chevron.right", "Later") { picked = min(now, Dates.shift(month, step)) }.disabled(span >= edge(now))
                }
                .padding(8).background(Look.card, in: .rect(cornerRadius: 26))
                Text("A summary by category, every expense, and money that came in or moved. The file isn't encrypted, so share it only with people you trust.").font(.footnote).foregroundStyle(Look.second).multilineTextAlignment(.center)
                ShareLink(item: Workbook(data: store.data, span: span), preview: SharePreview("Kharchly \(span).xlsx")) { Text("Export").fontWeight(.semibold).foregroundStyle(n == 0 ? AnyShapeStyle(Look.second) : AnyShapeStyle(Look.onAccent)).frame(maxWidth: .infinity, minHeight: 38) }.buttonStyle(.glassProminent).disabled(n == 0)
                Spacer(minLength: 0)
            }
            .padding(20).background(Look.page)
            .navigationTitle("Export to Excel").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark") { dismiss() }.tint(.primary) } }
        }
        .presentationDetents([.height(430), .large])
    }
    private func arrow(_ symbol: String, _ name: String, _ go: @escaping () -> Void) -> some View { Button(action: go) { Image(systemName: symbol).font(.title3).frame(width: 48, height: 48).contentShape(.rect) }.tint(.primary).accessibilityLabel(name) }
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
    private struct Found { var data: AppData, made: Date? }
    @State private var found: Found?
    @State private var problem: String?
    func body(content: Content) -> some View {
        content
            .fileImporter(isPresented: $isPresented, allowedContentTypes: [.json]) { result in
                do {
                    let url = try result.get(), allowed = url.startAccessingSecurityScopedResource()
                    defer { if allowed { url.stopAccessingSecurityScopedResource() } }
                    let file = try Backup.load(url), backup = try Backup.read(file)
                    if store.data.entries.isEmpty { store.restore(backup) } else { found = Found(data: backup, made: Backup.made(file)) }
                } catch { problem = error.localizedDescription }
            }
            .alert("Replace everything?", isPresented: .init(get: { found != nil }, set: { if !$0 { found = nil } }), presenting: found) { backup in
                Button("Replace", role: .destructive) { store.restore(backup.data) }
                Button("Cancel", role: .cancel) {}
            } message: { b in
                let n = b.data.entries.count
                Text("This backup\(b.made.map { " from \(Dates.short(Dates.today($0)))" } ?? "") has \(n) \(n == 1 ? "expense" : "expenses"). Importing it replaces the \(store.data.entries.count) now on this iPhone, along with your accounts, goals and settings.")
            }
            .alert("Couldn't import", isPresented: .init(get: { problem != nil }, set: { if !$0 { problem = nil } })) { Button("OK") {} } message: { Text(problem ?? "") }
    }
}
