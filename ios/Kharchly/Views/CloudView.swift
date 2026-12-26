import SwiftUI
import UniformTypeIdentifiers

struct CloudView: View {
    @Environment(Store.self) private var store
    @Environment(CloudKeeper.self) private var keeper
    private enum Page: String, Identifiable { case new, code, restore; var id: String { rawValue } }
    private struct Problem { var title: String, text: String }
    @State private var every = 7
    @State private var open: Page?
    @State private var problem: Problem?

    var body: some View {
        let cloud = store.data.settings.cloud
        Form {
            Group { if let cloud { on(cloud) } else { off }; Section { NavigationLink("How Your Data Is Handled") { PrivacyView() } } }.listRowBackground(Look.card)
        }
        .kharchlyPage().navigationTitle("Cloud Backup").navigationBarTitleDisplayMode(.inline)
        .sheet(item: $open) { page in
            switch page {
            case .new: CodeSheet(given: nil) { code in start(code) }
            case .code: CodeSheet(given: cloud?.code)
            case .restore: RestoreSheet(own: cloud?.code)
            }
        }
        .alert(problem?.title ?? "", isPresented: .init(get: { problem != nil }, set: { if !$0 { problem = nil } }), presenting: problem) { _ in Button("OK") {} } message: { Text($0.text) }
    }
    @ViewBuilder private var off: some View {
        Section {
            point("icloud.and.arrow.up", "Backs up by itself", "Lose or change your phone, and you can get everything back. It works with the web app too, on iPhone and Android.")
            point("lock", "Only you can read it", "Your data is encrypted on this iPhone before it's sent. Nobody else can open it, not even the maker of Kharchly.")
            point("key", "A code, not an account", "You get a recovery code to keep. If you lose it, nobody can open your backups for you.")
        }
        Section("How often") { rhythm($every) }
        Section { Button("Turn On Cloud Backup") { open = .new }.fontWeight(.semibold); Button("I Have a Recovery Code") { open = .restore } }
    }
    @ViewBuilder private func on(_ cloud: CloudPlan) -> some View {
        Section {
            LabeledContent("Last backup") { Text(cloud.last.map { Self.moment($0, store.today) } ?? "Not yet").foregroundStyle(keeper.trouble != nil && !keeper.busy ? Look.warn : Look.second) }
            if keeper.busy { HStack(spacing: 10) { Text("Backing up…").foregroundStyle(Look.second); ProgressView() } } else { Button("Back Up Now", action: now) }
        } footer: { if let t = keeper.trouble, !keeper.busy { Text("The last try didn't work. \(CloudKeeper.words(t)) Kharchly keeps trying when you open it.") } }
        Section { rhythm(Binding { cloud.every } set: { v in store.commit { $0.settings.cloud?.every = v } }) } header: { Text("How often") } footer: { Text("Kharchly backs up when you open or leave it, if it's time and something has changed. The last five backups are kept.") }
        Section { Button("Show Recovery Code") { open = .code }; Button("Restore an Earlier Backup") { open = .restore } } footer: { Text("Your recovery code brings your data back on another phone.") }
        Section {
            AskButton(title: "Turn Off Cloud Backup", red: false, question: "Turn off Cloud Backup?", words: "The backups you already have stay online. Save your recovery code first, because this iPhone will forget it.", yes: "Turn Off") { keeper.stop(); store.notice = .init(text: "Cloud Backup is off") }
            AskButton(title: "Delete My Cloud Backups", question: "Delete your cloud backups?", words: "This deletes every online copy and turns Cloud Backup off. What you have on this iPhone stays.", yes: "Delete", action: erase)
        }
        .disabled(keeper.busy)
    }
    private func rhythm(_ value: Binding<Int>) -> some View { Picker("How often", selection: value) { Text("Daily").tag(1); Text("Weekly").tag(7); Text("14 days").tag(14) }.pickerStyle(.segmented).labelsHidden() }
    private func point(_ symbol: String, _ title: String, _ text: String) -> some View { HStack(alignment: .top, spacing: 12) { SymbolBadge(symbol: symbol, tint: Look.accent); VStack(alignment: .leading, spacing: 2) { Text(title); Text(text).font(.subheadline).foregroundStyle(Look.second) } }.accessibilityElement(children: .combine) }

    private func start(_ code: String) {
        Task { if let t = await keeper.start(code, every: every) { problem = Problem(title: "Cloud Backup is on", text: "The first backup didn't work, so Kharchly will try again. \(CloudKeeper.words(t))") } else { store.notice = .init(text: "Cloud Backup is on and up to date") } }
    }
    private func erase() { Task { if let t = await keeper.erase() { problem = Problem(title: "Couldn't delete them", text: "Nothing was deleted. \(CloudKeeper.words(t))") } else { store.notice = .init(text: "Cloud backups deleted") } } }
    private func now() {
        Task {
            switch await keeper.now() {
            case .done: store.notice = .init(text: "Backed up")
            case .same: store.notice = .init(text: "Already backed up. Nothing has changed since.")
            case .failed(let t): problem = Problem(title: "Couldn't back up", text: CloudKeeper.words(t))
            }
        }
    }
    /// "Today, 14:05"
    @MainActor static func moment(_ at: Int, _ today: ISODate) -> String { let d = Date(timeIntervalSince1970: Double(at) / 1000); return "\(Dates.day(Dates.today(d), today: today)), \(Clock.text(Dates.clock(d)))" }
}

/// Shows a code to keep. A new one turns nothing on until the person says they've saved it.
private struct CodeSheet: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    var given: String?
    var saved: ((String) -> Void)?
    @State private var code = ""
    @State private var copied = false
    @State private var passed = false
    var body: some View {
        NavigationStack {
            Group {
                if given != nil, let lock = store.data.settings.lock, !passed { LockPad(choice: lock, auto: true) { passed = true } } else { page }
            }
            .background(Look.page)
            .navigationTitle(saved != nil ? "Save Your Recovery Code" : "Recovery Code").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark") { dismiss() }.tint(.primary) } }
        }
        .onAppear { if code.isEmpty { code = given ?? Vault.newCode() } }
        .interactiveDismissDisabled(saved != nil)
    }
    private var page: some View {
        ScrollView {
            VStack(spacing: 16) {
                Text("This is the only way to open your backups on another phone. Nobody can recover it for you.").foregroundStyle(Look.second).multilineTextAlignment(.center)
                VStack(spacing: 6) {
                    Text(Vault.show(code)).font(.system(.title3, design: .monospaced).weight(.semibold)).multilineTextAlignment(.center).lineSpacing(6).frame(maxWidth: 270).privacySensitive()
                        .accessibilityLabel("Recovery code").accessibilityValue(code.map(String.init).joined(separator: " "))
                    Button {
                        // Leaves the clipboard again after ten minutes, and isn't passed on to other devices.
                        UIPasteboard.general.setItems([[UTType.utf8PlainText.identifier: Vault.show(code)]], options: [.localOnly: true, .expirationDate: Date(timeIntervalSinceNow: 600)])
                        copied = true
                    } label: { Label(copied ? "Copied" : "Copy Code", systemImage: copied ? "checkmark" : "doc.on.doc").frame(minHeight: 44).contentShape(.rect) }
                }
                .padding(.top, 20).padding(.bottom, 8).frame(maxWidth: .infinity).background(Look.card, in: .rect(cornerRadius: 26))
                Text("A good place is the Passwords app on your iPhone. Tap +, enter Kharchly as the website or label, and paste the code as the password. The copied code clears itself after 10 minutes.").font(.subheadline).foregroundStyle(Look.second)
                if let saved { MainButton(title: "I've Saved It") { dismiss(); saved(code) }.padding(.top, 6) }
            }
            .padding(20)
        }
    }
}

/// With `own` it lists this phone's backups. Without, it asks for a code first.
struct RestoreSheet: View {
    @Environment(Store.self) private var store
    @Environment(CloudKeeper.self) private var keeper
    @Environment(\.dismiss) private var dismiss
    var own: String?
    @State private var typed = ""
    @State private var error: String?
    @State private var busy = false
    @State private var code = ""
    @State private var list: [CloudServer.Stored] = []
    @State private var chosen: CloudServer.Stored?
    @FocusState private var typing: Bool
    private var anything: Bool { let d = store.data; return !(d.entries.isEmpty && d.accounts.isEmpty && d.goals.isEmpty && d.recurring.isEmpty && d.flows.isEmpty) }

    var body: some View {
        NavigationStack {
            Form {
                Group {
                    if !list.isEmpty {
                        Section {
                            ForEach(list) { b in
                                Button { if anything { chosen = b } else { restore(b) } } label: { LabeledContent { Text(ByteCountFormatter.string(fromByteCount: Int64(b.size), countStyle: .file)) } label: { Text(CloudView.moment(b.at, store.today)); if b.id == list.first?.id { Text("Newest") } }.contentShape(.rect) }.buttonStyle(.plain).disabled(busy)
                            }
                        } header: { Text(busy ? "Restoring…" : "Choose a backup") } footer: { wrong }
                    } else if own == nil {
                        Section { TextField("Recovery code", text: $typed, prompt: Text("XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"), axis: .vertical).font(.system(.body, design: .monospaced)).lineLimit(2...3).textInputAutocapitalization(.characters).autocorrectionDisabled().focused($typing).onChange(of: typed) { error = nil; if typed.contains("\n") { typed = typed.replacingOccurrences(of: "\n", with: ""); look(typed) } } } header: { Text("Recovery code") } footer: { wrong }
                        Section { Button(busy ? "Looking…" : "Find My Backups") { look(typed) }.fontWeight(.semibold).disabled(busy || typed.trimmingCharacters(in: .whitespaces).isEmpty) } footer: { Text("It's the code you saved when you turned on Cloud Backup. Afterwards, use Kharchly on one phone only. Two with the same code would push out each other's backups.") }
                    } else { Section { if error == nil { HStack(spacing: 10) { ProgressView(); Text("Looking for your backups…").foregroundStyle(Look.second) } } } footer: { wrong } }
                }
                .listRowBackground(Look.card)
            }
            .kharchlyPage()
            .navigationTitle(own == nil ? "Use a Recovery Code" : "Restore a Backup").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark") { dismiss() }.tint(.primary) } }
            .alert("Replace everything?", isPresented: .init(get: { chosen != nil }, set: { if !$0 { chosen = nil } }), presenting: chosen) { b in Button("Replace", role: .destructive) { restore(b) }; Button("Cancel", role: .cancel) {} } message: { b in
                let n = store.data.entries.count
                Text("The backup from \(CloudView.moment(b.at, store.today)) replaces \(n > 0 ? "the \(n) \(n == 1 ? "expense" : "expenses") now on this iPhone, along with your" : "your") accounts, goals and settings.")
            }
        }
        .onAppear { if let own { look(own) } else { typing = true } }
    }
    @ViewBuilder private var wrong: some View { if let error { Text(error).foregroundStyle(Look.danger) } }
    private func look(_ text: String) {
        guard !busy else { return }
        error = nil
        guard let read = Vault.read(text) else { error = "That code isn't right. It has 28 letters and numbers, so look for one that's missing or mixed up."; return }
        typing = false; busy = true
        Task {
            do { list = try await keeper.list(read); code = read } catch CloudServer.Trouble.missing { error = "There are no backups for this code. They may have been deleted, or not used for two years." } catch { self.error = CloudKeeper.words(error) }
            busy = false
        }
    }
    private func restore(_ b: CloudServer.Stored) {
        busy = true; error = nil
        Task { do { try await keeper.restore(code, b.at, newest: list.first?.at ?? b.at, typed: own == nil); dismiss() } catch { self.error = CloudKeeper.words(error) }; busy = false }
    }
}

/// Shown on Home once backups have been failing for a few days.
struct CloudNotice: View {
    @Environment(Store.self) private var store
    @Environment(Router.self) private var router
    @Environment(CloudKeeper.self) private var keeper
    var body: some View {
        if store.data.settings.cloud == nil, store.data.settings.needsCode {
            Button { router.page = .cloud } label: {
                HStack(spacing: 12) {
                    SymbolBadge(symbol: "key", tint: Look.warn)
                    VStack(alignment: .leading, spacing: 1) { Text("Cloud Backup needs your recovery code"); Text("It isn't on this iPhone yet. Tap to enter it.").font(.subheadline).foregroundStyle(Look.second) }
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary)
                }
                .padding(.horizontal, 16).padding(.vertical, 12).background(Look.card, in: .rect(cornerRadius: 26)).accessibilityElement(children: .combine)
            }
            .buttonStyle(.plain)
        } else if let cloud = store.data.settings.cloud, keeper.trouble != nil, !keeper.busy, cloud.isLate(store.today) {
            Button { router.page = .cloud } label: {
                HStack(spacing: 12) {
                    SymbolBadge(symbol: "exclamationmark.icloud", tint: Look.warn)
                    VStack(alignment: .leading, spacing: 1) { Text("Cloud Backup isn't working"); Text(cloud.last.map { "Last backup: \(CloudView.moment($0, store.today))" } ?? "Kharchly hasn't been able to back up yet").font(.subheadline).foregroundStyle(Look.second) }
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary)
                }
                .padding(.horizontal, 16).padding(.vertical, 12).background(Look.card, in: .rect(cornerRadius: 26)).accessibilityElement(children: .combine)
            }
            .buttonStyle(.plain)
        }
    }
}

struct PrivacyView: View {
    var body: some View {
        Form {
            Group {
                part("On your iPhone", ["Everything you enter is kept on this iPhone. Kharchly has no accounts, ads, trackers or analytics.", "If you use Apple's iCloud Backup, its copy of your iPhone includes Kharchly.", "Backup files you export aren't encrypted. Keep them somewhere private."])
                part("Receipts and payment screenshots", ["Pictures you add stay on this iPhone, and can only be read while it's unlocked. They are never sent anywhere, and are left out of Cloud Backup, exported files and iCloud Backup.", "Kharchly reads the amount, shop and date with the iPhone's own text recognition, without the internet. It keeps the picture and what fills the form, and nothing else it read. Where and when a photo was taken is removed.", "Kharchly only sees the pictures you choose, not the rest of your photos."])
                part("Widgets", ["Widgets show a few numbers that Kharchly keeps for them on this iPhone. With App Lock on, they hide amounts unless you allow them."])
                part("Cloud Backup, if you turn it on", ["Your data is encrypted on this iPhone, with a key made from your recovery code. Kharchly sends only the encrypted copy, and never the code or the key.", "Nobody else can read a backup, including the maker of Kharchly and Cloudflare, the company whose servers store it. That also means nobody can help if you lose the code.", "The code that does all this is public on GitHub, so anyone can check it."])
                part("What the server can see", ["A random-looking name for your backups, when each one was made, and its size. It isn't told your name, email or phone number.", "Your internet address reaches Cloudflare, as it does with any website. To stop misuse, the server keeps a scrambled mark of that address for up to two days. The mark isn't linked to your backups."])
                part("How long it's kept", ["Your last five backups are kept. Backups that haven't been added to for two years are deleted.", "Delete My Cloud Backups, on the Cloud Backup page, removes them all at once. Encrypted traces can stay in Cloudflare's own safety copies for up to 30 days."])
                Section("Questions") {
                    Text("Kharchly is made by Dibyanshu Anshumaan. Anything you ask on GitHub is public, so never post your recovery code or your expenses there.")
                    SwiftUI.Link("Ask on GitHub", destination: URL(string: "https://github.com/DibyanshuAnshumaan/Kharchly/issues")!)
                }
            }
            .listRowBackground(Look.card)
        }
        .kharchlyPage().navigationTitle("Your Data").navigationBarTitleDisplayMode(.inline)
    }
    private func part(_ title: String, _ lines: [String]) -> some View { Section(title) { VStack(alignment: .leading, spacing: 10) { ForEach(lines, id: \.self) { Text($0) } }.padding(.vertical, 4) } }
}
