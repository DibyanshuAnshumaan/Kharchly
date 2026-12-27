import SwiftUI

/// Quick Add, and changing an expense that's already there.
struct ExpenseView: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    var entry: Entry?
    /// The bill this is the payment for.
    var bill: Recurring?
    /// A friend to start with, who shares this or paid for it.
    var friend: String? = nil, theyPaid = false
    /// Opens on choosing a picture.
    var scanning = false

    @State private var typed = Typed()
    @State private var note = ""
    @State private var category = ""
    @State private var mode = Mode.upi
    @State private var account: String?
    /// Empty until the person picks one. A new expense then takes the moment it is saved.
    @State private var picked: Date?
    @State private var opened = Date()
    @State private var ready = false
    @State private var arrived = false
    @State private var question: Question?
    /// The bill this pays. For a new expense nothing is chosen yet, and one that looks like a bill is asked about when it's saved.
    @State private var ruleId: String?
    @State private var linking = false
    /// Its receipts, and what was read from the last one added.
    @State private var pictures: [URL] = []
    @State private var looking: URL?
    @State private var reading = false
    @State private var asked = false
    @State private var source: PictureSource?
    @State private var remark: String?
    @State private var split = Friends.Split()
    @State private var paidBy: String?
    /// Friends typed in while splitting, who aren't saved yet.
    @State private var added: [Person] = []
    @State private var splitting = false
    /// Past expenses to offer. Looked up when the note changes, and not for every digit of the amount.
    @State private var remembered: [Memory] = []
    @FocusState private var typing: Bool

    /// Only for what happens at a tap, and inside Apart. Read by the page itself, it would draw the whole page again for every digit.
    private var amount: Paise { typed.amount }
    private var when: Date { picked ?? entry.map { Dates.moment($0.date, $0.time) } ?? opened }
    /// What each friend owes. Nothing when the split doesn't fit the amount.
    private var shares: [Share]? { paidBy != nil || split.people.isEmpty ? [] : Friends.shares(amount, split) }

    var body: some View {
        let memories = shared ? [] : remembered
        let exact = memories.first { !note.isEmpty && $0.key == Memory.words(note) }
        let chosen = category.isEmpty ? exact?.categoryId ?? "" : category
        NavigationStack {
            VStack(spacing: 10) {
                Spacer(minLength: 0)
                Apart { AmountText(raw: typed.raw, fresh: typed.fresh) }
                Spacer(minLength: 0)
                TextField("Note", text: $note, prompt: Text("What was it for?").foregroundStyle(Look.second)).accessibilityLabel("Note").multilineTextAlignment(.center).focused($typing).submitLabel(.done).frame(minHeight: 44).contentShape(.rect).onTapGesture { typing = true }
                    .onChange(of: note) { if note.count > 80 { note = String(note.prefix(80)) }; remember() }
                linked
                if !pictures.isEmpty || reading || remark != nil { receipts } else if !memories.isEmpty { Apart { suggestions(note.isEmpty ? Array(memories.prefix(3)) : memories) } }
                CategoryPicker(chosen: chosen, keep: entry?.categoryId) { category = $0 }.equatable()
                Apart { pills }
                if !typing { Keypad(typed: typed, height: 60) }
                Apart { MainButton(title: reading ? "Reading the picture…" : label(chosen)) { save(chosen) }.disabled(reading || amount == 0 || chosen.isEmpty || shares == nil) }
            }
            .padding(.horizontal, 20).padding(.bottom, 10)
            .background(Look.page)
            .navigationTitle(bill != nil ? "Log Payment" : entry == nil ? "New Expense" : "Edit Expense").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel", systemImage: "xmark") { dismiss() }.tint(.primary) }.lighter()
                ToolbarItem(placement: .primaryAction) { PictureMenu(full: pictures.count >= Receipts.most, source: $source).tint(.primary).disabled(reading) }.lighter()
                if let entry { ToolbarItem(placement: .destructiveAction) { Button("Delete", systemImage: "trash", role: .destructive) { dismiss(); store.delete(entry) } }.lighter() }
            }
        }
        .onAppear(perform: fill)
        // Photos, the camera and Files are only loaded once this sheet has arrived, so that it opens sooner.
        .background { if arrived { Color.clear.modifier(PictureTaker(source: $source, busy: $reading, room: Receipts.most - pictures.count, add: take)) } }
        .task {
            try? await Task.sleep(for: .milliseconds(450)); arrived = true
            if scanning, !asked { asked = true; try? await Task.sleep(for: .milliseconds(50)); source = .photos }
        }
        .fullScreenCover(isPresented: .init(get: { looking != nil }, set: { if !$0 { looking = nil } })) { PictureViewer(urls: pictures, at: looking ?? pictures.first) { drop($0) } }
        .sheet(isPresented: $linking) { LinkSheet(chosen: ruleId, date: Dates.today(when), except: entry?.id) { ruleId = $0 } }
        .sheet(isPresented: $splitting) { SplitSheet(amount: amount, split: $split, paidBy: $paidBy, added: $added) }
        .alert("Is this for \(question?.match.rule.name ?? "a bill")?", isPresented: .init(get: { question != nil }, set: { if !$0 { question = nil } }), presenting: question) { q in
            Button("Yes, Mark It Paid") { finish(q.entry, bill: q.match.rule.id, quick: q.quick) }
            Button("No, It's Something Else") { finish(q.entry, quick: q.quick) }
            Button("Cancel", role: .cancel) {}
        } message: { q in
            let r = q.match.rule, t = q.match.target, due = Dates.near(t.due, store.today)
            Text(t.replaces != nil ? "Kharchly already added \(Money.inr(r.amount)) for \(due). Yes replaces it with this expense, so it isn't counted twice." : "\(Money.inr(r.amount)), \(t.due < store.today ? "was due" : "due") \(t.due == store.today ? "today" : due).")
        }
    }
    /// The bill this expense pays. A tap chooses another one, or none.
    @ViewBuilder private var linked: some View {
        let rule = ruleId.flatMap { id in store.data.recurring.first { $0.id == id } }, automatic = entry?.recurringId != nil && entry?.link == nil // added by the app for its bill already
        if let rule {
            Button { hideKeyboard(); linking = true } label: { Label(words(rule), systemImage: "checkmark.circle").modifier(Pill()) }.buttonStyle(.plain).accessibilityHint("Chooses another bill, or none")
        } else if entry != nil, !automatic, store.data.recurring.contains(where: { !$0.paused }) {
            Button { hideKeyboard(); linking = true } label: { Label("Link a bill", systemImage: "link").foregroundStyle(Look.second).modifier(Pill()) }.buttonStyle(.plain)
        }
    }
    private func words(_ rule: Recurring) -> String {
        if let link = entry?.link, link.ruleId == rule.id { return "Paid \(rule.name), due \(Dates.near(link.due, store.today))" }
        return "\(rule.name), \(LinkSheet.words(Bills.target(rule, on: Dates.today(when), store.index.billed.filter { $0.id != entry?.id }), store.today))"
    }

    // ----- receipts -----
    private var receipts: some View {
        VStack(spacing: 6) {
            ScrollView(.horizontal) { HStack(spacing: 10) {
                ForEach(pictures, id: \.self) { url in
                    Button { hideKeyboard(); looking = url } label: { Thumb(url: url).frame(width: 46, height: 46).clipShape(.rect(cornerRadius: 12)) }
                        .buttonStyle(.plain).accessibilityLabel("Receipt \((pictures.firstIndex(of: url) ?? 0) + 1)")
                }
                if reading { ProgressView().frame(width: 46, height: 46) }
            } }
            .scrollIndicators(.hidden).scrollClipDisabled().defaultScrollAnchor(.center, for: .alignment).fixedSize(horizontal: false, vertical: true)
            if let remark { Text(remark).font(.footnote).foregroundStyle(Look.second).multilineTextAlignment(.center) }
        }
        .frame(maxWidth: .infinity)
    }
    private func drop(_ url: URL) { pictures.removeAll { $0 == url }; remark = nil }
    /// Keeps new pictures, and fills in what is still empty from the first one that says something.
    private func take(_ new: [URL], _ found: Reader.Found) {
        pictures = Array((pictures + new).prefix(Receipts.most)); remark = nil
        guard entry == nil else { return }
        switch found.trouble {
        case .failed: remark = "This payment looks like it didn't go through, so nothing was filled in."; return
        case .received: remark = "This looks like money you received. For that, use Money In on the Money tab."; return
        case nil: break
        }
        var filled = false
        if amount == 0, let sum = found.amount { typed.start(sum); filled = true }
        if note.isEmpty, !found.name.isEmpty { note = found.name; filled = true }
        if picked == nil, let day = found.date, day != store.today || found.time != nil {
            // With no time on it, the middle of that day.
            let at = Dates.moment(day, found.time)
            if at <= Date() || day < store.today { picked = at; filled = true }
        }
        let same = store.data.entries.contains { e in e.amount == amount && amount > 0 && e.date == found.date && (e.time == found.time || Memory.words(e.note) == Memory.words(note)) }
        if same { remark = "You may have added this one already. Check History before saving." } else if filled { remark = "Read from the picture. Check it before saving." } else if amount == 0, store.data.settings.readPictures { remark = "Nothing could be read from it, so enter the amount yourself." }
    }

    private func remember() {
        guard entry == nil, bill == nil, store.data.settings.remember else { return }
        remembered = Memory.recall(store.index.past, typed: note, date: store.today, time: Dates.clock(when))
    }
    private func fill() {
        guard !ready else { return }
        ready = true
        remember()
        ruleId = bill?.id ?? entry?.link?.ruleId
        if let entry { pictures = store.receipts.of(entry.id) }
        if let entry {
            typed.start(entry.amount); note = entry.note; category = entry.categoryId; mode = entry.mode; account = entry.accountId; split = Friends.split(entry.amount, entry.shares); paidBy = entry.paidBy
        } else if let bill {
            typed.start(bill.amount); note = bill.name; category = bill.categoryId; mode = bill.mode; account = bill.accountId
        } else {
            mode = store.data.settings.lastMode; account = store.data.usualAccount(mode)
            if let friend { if theyPaid { paidBy = friend } else { split.people = [.init(id: friend, fixed: nil)] } }
        }
    }
    private func label(_ category: String) -> String { amount == 0 ? (paidBy == nil ? "Enter an amount" : "Enter your share") : category.isEmpty ? "Choose a category" : shares == nil ? "Check the split" : "Save \(Money.inr(amount))" }

    private func save(_ category: String) {
        guard amount > 0, !category.isEmpty, let shares else { return }
        var e = entry ?? Entry(id: Store.newId(), amount: 0, categoryId: "", note: "", mode: .upi, date: store.today, createdAt: Store.stamp(), time: Dates.clock())
        e.amount = amount; e.categoryId = category; e.note = note.trimmingCharacters(in: .whitespacesAndNewlines); e.mode = mode; e.accountId = mode == .cash ? nil : account; e.shares = shares; e.paidBy = paidBy
        if let picked { e.date = Dates.today(picked); e.time = Dates.clock(picked) }
        if entry == nil && ruleId == nil && bill == nil { check(e, quick: false) } else { finish(e, bill: ruleId, quick: false) }
    }
    /// Adds a past expense again. A price typed first takes the place of the usual one.
    private func again(_ m: Memory) {
        let still = store.data.accounts.contains { $0.id == m.accountId && !$0.archived }
        let e = Entry(id: Store.newId(), amount: amount > 0 ? amount : m.amount, categoryId: m.categoryId, note: m.note, mode: m.mode, accountId: m.mode == .cash ? nil : still || m.accountId == nil ? m.accountId : store.data.usualAccount(m.mode),
                      date: picked.map { Dates.today($0) } ?? store.today, createdAt: Store.stamp(), time: Dates.clock(picked ?? Date()))
        check(e, quick: true)
    }
    /// A new expense that looks like a bill is asked about, so the bill isn't paid or counted twice.
    private func check(_ e: Entry, quick: Bool) {
        if let match = Bills.suggest(amount: e.amount, categoryId: e.categoryId, note: e.note, date: e.date, entries: store.index.billed, rules: store.data.recurring) { question = Question(match: match, entry: e, quick: quick) } else { finish(e, quick: quick) }
    }
    private func finish(_ e: Entry, bill: String? = nil, quick: Bool) { store.save(e, replacing: entry, bill: bill, quick: quick, friends: added, pictures: pictures); dismiss() }

    private func suggestions(_ list: [Memory]) -> some View {
        ScrollView(.horizontal) {
            HStack(spacing: 8) {
                ForEach(list) { m in
                    let price = Money.inr(amount > 0 ? amount : m.amount), about = "\(store.data.category(m.categoryId).name), \(m.mode.short)"
                    Button { again(m) } label: {
                        VStack(alignment: .leading, spacing: 0) { Text("\(m.note) \(Text(price).bold())"); Text(about).font(.caption).foregroundStyle(Look.second) }
                            .font(.subheadline).lineLimit(1).padding(.horizontal, 15).padding(.vertical, 7).background(.fill.tertiary, in: .rect(cornerRadius: 18))
                    }
                    .buttonStyle(.plain).accessibilityLabel("Add \(m.note), \(price), \(about)")
                }
            }
            .frame(minHeight: 50)
        }
        .scrollIndicators(.hidden).scrollClipDisabled().fixedSize(horizontal: false, vertical: true)
    }
    private var pills: some View {
        ScrollViewReader { bar in
            ScrollView(.horizontal) {
                HStack(spacing: 8) {
                    WhenPill(when: when, hasTime: hasTime, picked: $picked)
                    if paidBy == nil { PayPill(mode: $mode, account: $account) }
                    Button { hideKeyboard(); splitting = true } label: { Text(splitText).foregroundStyle(shared ? AnyShapeStyle(.primary) : AnyShapeStyle(Look.second)).modifier(Pill()) }.buttonStyle(.plain).id("split")
                }
            }
            .scrollIndicators(.hidden).scrollClipDisabled().defaultScrollAnchor(.center, for: .alignment).fixedSize(horizontal: false, vertical: true)
            // Three long ones don't fit side by side. Who shares it matters most then.
            .onAppear { if shared { bar.scrollTo("split", anchor: .trailing) } }
            .onChange(of: splitText) { if shared { withAnimation(Tone.shared.light ? nil : .default) { bar.scrollTo("split", anchor: .trailing) } } }
        }
    }
    private var shared: Bool { paidBy != nil || !split.people.isEmpty }
    private func name(_ id: String) -> String { (store.data.people + added).first { $0.id == id }?.name ?? "A friend" }
    private var splitText: String {
        if let paidBy { return "\(name(paidBy)) paid" }
        let people = split.people
        guard let first = people.first else { return "Split" }
        guard amount > 0, let shares else { return "Split with \(people.count == 1 ? name(first.id) : "\(people.count)")" }
        return "\(people.count == 1 ? "\(name(first.id)) owes" : "\(people.count) friends owe") \(Money.inr(shares.reduce(0) { $0 + $1.amount }))"
    }
    /// Expenses added by a bill have a day and no time, until the person picks one.
    private var hasTime: Bool { entry == nil || entry?.time != nil || picked != nil }
}

/// Which bill this looks like, and the expense waiting for the answer.
private struct Question: Identifiable { let id = UUID(); var match: Bills.Match, entry: Entry, quick: Bool }

/// Chooses which recurring expense a payment is for.
struct LinkSheet: View {
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    var chosen: String?, date: ISODate, except: String?
    var pick: (String?) -> Void
    var body: some View {
        let entries = store.index.billed.filter { $0.id != except }
        let options = store.data.recurring.filter { !$0.paused || $0.id == chosen }.map { (rule: $0, target: Bills.target($0, on: date, entries)) }.stableSorted { $0.target.due < $1.target.due }
        NavigationStack {
            List {
                Section {
                    Button { pick(nil); dismiss() } label: { HStack { Text("Not a recurring payment"); Spacer(); if chosen == nil { tick } }.frame(minHeight: 30).contentShape(.rect) }.buttonStyle(.plain)
                    ForEach(options, id: \.rule.id) { o in
                        let c = store.data.category(o.rule.categoryId)
                        Button { pick(o.rule.id); dismiss() } label: {
                            HStack(spacing: 12) {
                                IconBadge(icon: c.icon, color: c.color)
                                VStack(alignment: .leading, spacing: 1) { Text(o.rule.name).lineLimit(1); Text("\(Money.inr(o.rule.amount)), \(Self.words(o.target, store.today))").font(.subheadline).foregroundStyle(Look.second) }
                                Spacer(minLength: 8)
                                if o.rule.id == chosen { tick }
                            }
                            .contentShape(.rect).accessibilityElement(children: .combine)
                        }
                        .buttonStyle(.plain)
                    }
                } footer: { Text("The recurring expense moves on to its next date, and isn't added a second time.") }
                .listRowBackground(Look.card)
            }
            .kharchlyPage().navigationTitle("Recurring Payment").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark") { dismiss() }.tint(.primary) } }
        }
        .presentationDetents([.medium, .large])
    }
    private var tick: some View { Image(systemName: "checkmark").fontWeight(.semibold).foregroundStyle(Look.accent).accessibilityLabel("Chosen") }
    static func words(_ t: Bills.Target, _ today: ISODate) -> String {
        let due = Dates.near(t.due, today)
        return t.replaces != nil ? "replaces the one added on \(due)" : "\(t.due < today ? "was due" : "due") \(t.due == today ? "today" : due)"
    }
}
