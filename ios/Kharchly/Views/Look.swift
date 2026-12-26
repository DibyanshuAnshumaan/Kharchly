import SwiftUI
import UIKit

/// The web app's colours, and Apple's own symbols in place of its icons.
enum Look {
    static let accent = Color(light: 0x5D60EF, dark: 0x818CF8)
    /// Text on the accent colour. White is too faint on the lighter purple of dark mode.
    static let onAccent = Color(light: 0xFFFFFF, dark: 0x0B0D11)
    /// Quieter text. A little stronger than the system's own grey, which is faint on these backgrounds.
    static let second = Color(light: 0x5F6772, dark: 0x98A2AF)
    static let amber = Color(light: 0xF9AE16, dark: 0xFBBF24)
    static let danger = Color(light: 0xC2321A, dark: 0xF87171)
    static let warn = Color(light: 0xB45309, dark: 0xFBBF24)
    static let good = Color(light: 0x047857, dark: 0x34D399)
    /// A plain colour, because the system's own fill comes out darker inside a menu's label on iOS 27.
    static let fill = Color(uiColor: .tertiarySystemFill)
    static let page = Color(light: 0xF8F9FA, dark: 0x0B0D11)
    static let card = Color(light: 0xFFFFFF, dark: 0x14171E)

    /// Made once, so a list can see that a colour hasn't changed.
    private static let colors: [String: Color] = [
        "orange": Color(light: 0xDF6D16, dark: 0xFB9F3C), "aqua": Color(light: 0x0B9384, dark: 0x2DD4BF), "yellow": Color(light: 0xB58005, dark: 0xFACC15), "magenta": Color(light: 0xD6337F, dark: 0xF472B6),
        "green": Color(light: 0x4D8B1B, dark: 0x86D95B), "violet": Color(light: 0x5F57E8, dark: 0x9A8CFA), "red": Color(light: 0xD33A2C, dark: 0xF87171),
    ]
    private static let blue = Color(light: 0x2563EB, dark: 0x60A5FA)
    static func color(_ name: String) -> Color { colors[name] ?? blue }
    static func symbol(_ icon: String) -> String { symbols[icon] ?? "tag" }
    /// In the order they are offered, with what VoiceOver calls them.
    static let icons = ["restaurant", "cafe", "fastfood", "cart", "bag", "shirt", "gift", "home", "flash", "water", "wifi", "phone", "tv", "receipt", "car", "bus", "train", "bicycle", "airplane", "globe", "book", "school", "laptop", "camera", "medkit", "barbell", "heart", "leaf", "film", "game", "music", "ticket", "people", "paw", "shield", "bank", "star", "pricetag"]
    static let names: [String: String] = ["restaurant": "Fork and knife", "cafe": "Cup", "fastfood": "Fast food", "cart": "Cart", "bag": "Bag", "shirt": "Shirt", "gift": "Gift", "home": "House", "flash": "Electricity", "water": "Water", "wifi": "Wi-Fi", "phone": "Phone", "tv": "TV", "receipt": "Receipt", "car": "Car", "bus": "Bus", "train": "Train", "bicycle": "Bicycle", "airplane": "Aeroplane", "globe": "Globe", "book": "Book", "school": "Graduation cap", "laptop": "Laptop", "camera": "Camera", "medkit": "Medical", "barbell": "Fitness", "heart": "Heart", "leaf": "Leaf", "film": "Film", "game": "Games", "music": "Music", "ticket": "Ticket", "people": "People", "paw": "Pets", "shield": "Insurance", "bank": "Building", "star": "Star", "pricetag": "Tag"]
    static let symbols: [String: String] = [
        "restaurant": "fork.knife", "cafe": "cup.and.saucer", "fastfood": "takeoutbag.and.cup.and.straw", "cart": "cart", "bag": "bag", "shirt": "tshirt", "gift": "gift", "home": "house",
        "flash": "bolt", "water": "drop", "wifi": "wifi", "phone": "iphone", "tv": "tv", "receipt": "doc.text", "car": "car", "bus": "bus", "train": "tram", "bicycle": "bicycle", "airplane": "airplane",
        "globe": "globe", "book": "book", "school": "graduationcap", "laptop": "laptopcomputer", "camera": "camera", "medkit": "cross.case", "barbell": "dumbbell", "heart": "heart", "leaf": "leaf",
        "film": "film", "game": "gamecontroller", "music": "music.note", "ticket": "ticket", "people": "person.2", "paw": "pawprint", "shield": "shield", "bank": "building.columns", "star": "star", "pricetag": "tag",
    ]
}

extension Color {
    init(light: UInt32, dark: UInt32) {
        func make(_ hex: UInt32) -> UIColor { UIColor(red: CGFloat(hex >> 16 & 0xFF) / 255, green: CGFloat(hex >> 8 & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1) }
        self.init(uiColor: UIColor { $0.userInterfaceStyle == .dark ? make(dark) : make(light) })
    }
}

/// An icon in its colour, on a plain round.
struct IconBadge: View {
    var icon: String, color: String
    @ScaledMetric(relativeTo: .body) private var size = 38
    var body: some View {
        Image(systemName: Look.symbol(icon)).font(.body).foregroundStyle(Look.color(color)).frame(width: size, height: size).background(.fill.tertiary, in: .circle).accessibilityHidden(true)
    }
}

/// The same round for something that isn't a category, such as an account.
struct SymbolBadge: View {
    var symbol: String, tint: Color = Look.second
    @ScaledMetric(relativeTo: .body) private var size = 38
    var body: some View { Image(systemName: symbol).font(.body).foregroundStyle(tint).frame(width: size, height: size).background(.fill.tertiary, in: .circle).accessibilityHidden(true) }
}

struct Pill: ViewModifier {
    func body(content: Content) -> some View { content.font(.subheadline).lineLimit(1).padding(.horizontal, 14).frame(minHeight: 36).background(Look.fill, in: .capsule).frame(minHeight: 44).contentShape(.rect) }
}
/// Puts the keyboard away. Called before something opens over a page, or the keyboard comes back once that closes.
@MainActor func hideKeyboard() { UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil) }

/// "14:05" in the iPhone's own way of writing it. Kept, because writing a time out is slow and lists hold many.
@MainActor enum Clock {
    private static var known: [String: String] = [:]
    static func text(_ time: String) -> String {
        if let t = known[time] { return t }
        let t = Dates.moment("2026-01-01", time).formatted(date: .omitted, time: .shortened); known[time] = t
        return t
    }
    /// In case the iPhone was switched between 12 and 24 hours.
    static func forget() { known = [:] }
}

/// The calendar itself. It closes once a day is tapped. The time can be changed first, and then Done closes it.
private struct CalendarPop: View {
    @Binding var date: Date
    var title: String, hasTime: Bool, last: Date? = nil
    var close: () -> Void
    var body: some View {
        VStack(spacing: 0) {
            HStack { Text(title).font(.headline); Spacer(); Button("Done", action: close).fontWeight(.semibold).frame(minWidth: 60, minHeight: 44, alignment: .trailing).contentShape(.rect) }.padding(.horizontal, 10)
            DatePicker(title, selection: Binding { date } set: { new in
                // Scrolling through months keeps the day's number, so it doesn't count as a choice.
                let day = { Calendar.current.component(.day, from: $0) }, chosen = day(new) != day(date)
                date = new
                if chosen { Task { try? await Task.sleep(for: .milliseconds(160)); close() } } // long enough to see what was tapped
            }, in: Date(timeIntervalSince1970: 0)...(last ?? Date(timeIntervalSince1970: 7_258_000_000)), displayedComponents: hasTime ? [.date, .hourAndMinute] : [.date])
                .datePickerStyle(.graphical).labelsHidden()
        }
        .frame(width: 320).padding(12).presentationCompactAdaptation(.popover)
    }
}
/// A day in a form.
struct DayRow: View {
    @Environment(Store.self) private var store
    var title: String
    @Binding var date: Date
    @State private var choosing = false
    var body: some View {
        Button { hideKeyboard(); choosing = true } label: { LabeledContent(title) { Text(Dates.day(Dates.today(date), today: store.today)).modifier(Pill()).foregroundStyle(.primary) } }.foregroundStyle(.primary)
            .popover(isPresented: $choosing) { CalendarPop(date: $date, title: title, hasTime: false) { choosing = false } }
    }
}
/// The day and time, with a calendar that opens over the page.
struct WhenPill: View {
    @Environment(Store.self) private var store
    var when: Date, hasTime: Bool
    @Binding var picked: Date?
    @State private var choosing = false
    var body: some View {
        Button { hideKeyboard(); choosing = true } label: {
            HStack(spacing: 5) { Text(Dates.day(Dates.today(when), today: store.today)); if hasTime { Text(Clock.text(Dates.clock(when))).foregroundStyle(Look.second) } }.modifier(Pill())
        }
        .buttonStyle(.plain).accessibilityLabel("Date and time").accessibilityValue(when.formatted(date: .long, time: hasTime ? .shortened : .omitted))
        .popover(isPresented: $choosing) {
            CalendarPop(date: Binding { when } set: { picked = min($0, Date()) }, title: hasTime ? "Date and Time" : "Date", hasTime: hasTime, last: max(when, Date())) { choosing = false }
        }
    }
}
/// How something is paid, and from which account.
struct PayPill: View {
    @Environment(Store.self) private var store
    @Binding var mode: Mode
    @Binding var account: String?
    var body: some View {
        Menu {
            // A new way of paying brings the account last used with it. The menu closes after each choice, and opens again for another account.
            Picker("Paid with", selection: Binding(get: { mode }, set: { mode = $0; account = store.data.usualAccount($0) })) { ForEach(Mode.allCases) { Text($0.label).tag($0) } }.pickerStyle(.inline)
            let can = store.data.accounts(for: mode)
            if !can.isEmpty {
                Picker(mode == .credit ? "Card" : "Account", selection: $account) {
                    ForEach(can) { Text($0.name).tag(String?.some($0.id)) }
                    Text("None").tag(String?.none)
                }.pickerStyle(.inline)
            }
        } label: { Text(words).modifier(Pill()) }
            .menuOrder(.fixed).buttonStyle(.plain).accessibilityLabel("Paid with \(words)")
    }
    private var words: String { [mode.short, store.data.accounts.first { $0.id == account }?.name].compactMap { $0 }.joined(separator: ", ") }
}
struct CategoryPicker: View, Equatable {
    /// Typing an amount then leaves the strip alone.
    nonisolated static func == (a: CategoryPicker, b: CategoryPicker) -> Bool { a.chosen == b.chosen && a.keep == b.keep }
    @Environment(Store.self) private var store
    var chosen: String
    /// An old expense keeps a category that has been removed since.
    var keep: String?
    var pick: (String) -> Void
    @State private var making = false
    var body: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 10) {
                ForEach(store.data.activeCategories + store.data.categories.filter { $0.archived && $0.id == keep }) { c in
                    let on = c.id == chosen
                    Button { pick(c.id) } label: {
                        VStack(spacing: 5) {
                            Image(systemName: Look.symbol(c.icon)).font(.title3).frame(width: 46, height: 46).foregroundStyle(on ? AnyShapeStyle(Look.page) : AnyShapeStyle(.primary)).background(on ? AnyShapeStyle(Look.color(c.color)) : AnyShapeStyle(.fill.tertiary), in: .circle)
                            Text(c.name).font(.caption).fontWeight(on ? .semibold : .regular).lineLimit(1)
                        }
                        .frame(minWidth: 58)
                    }
                    .buttonStyle(.plain).accessibilityAddTraits(on ? .isSelected : [])
                }
                Button { hideKeyboard(); making = true } label: {
                    VStack(spacing: 5) { Image(systemName: "plus").font(.title3).frame(width: 46, height: 46).foregroundStyle(Look.second).background { Circle().strokeBorder(Look.second.opacity(0.4), style: StrokeStyle(lineWidth: 1.2, dash: [4, 3])) }; Text("New").font(.caption) }.frame(minWidth: 58)
                }
                .buttonStyle(.plain).accessibilityLabel("New category")
            }
        }
        .scrollIndicators(.hidden).scrollClipDisabled().fixedSize(horizontal: false, vertical: true)
        .sheet(isPresented: $making) { CategoryForm(made: pick) }
    }
}

/// One expense, the same on Home and in History.
struct EntryRow: View {
    @Environment(Store.self) private var store
    var entry: Entry
    var body: some View {
        let category = store.data.category(entry.categoryId), back = store.paidBack[entry.id] ?? 0
        HStack(spacing: 12) {
            IconBadge(icon: category.icon, color: category.color)
            VStack(alignment: .leading, spacing: 1) {
                Text(entry.note.isEmpty ? category.name : entry.note).lineLimit(1)
                let detail = details(category, back)
                if !detail.isEmpty { Text(detail).font(.subheadline).foregroundStyle(Look.second).lineLimit(1) }
            }
            Spacer(minLength: 8)
            Text(Money.inr(entry.amount - back))
        }
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
    }
    private func details(_ category: Category, _ back: Paise) -> String {
        var parts: [String] = []
        if !entry.note.isEmpty, entry.note.lowercased() != category.name.lowercased() { parts.append(category.name) }
        if let time = entry.time { parts.append(Clock.text(time)) }
        if let friend = entry.paidBy { parts.append("\(store.data.people.first { $0.id == friend }?.name ?? "A friend") paid") }
        if back > 0 { parts.append("\(Money.inr(back)) back") } else if !entry.shares.isEmpty { parts.append("Split") }
        return parts.joined(separator: " · ")
    }
}

/// Part of a list that sits on the page itself, without a card. A list cuts its rows to a rounded shape, which took
/// the corner off headlines, so this is the section's header instead: nothing cuts that.
struct PlainSection<Content: View>: View {
    @ViewBuilder var content: Content
    var body: some View {
        Section {} header: { content.font(.body).foregroundStyle(.primary).textCase(nil).frame(maxWidth: .infinity, alignment: .leading).listRowInsets(EdgeInsets(top: 4, leading: 0, bottom: 8, trailing: 0)) }
    }
}

/// Words that act as a button, with room round them for a finger.
struct TextButton: View {
    var title: String
    var action: () -> Void
    var body: some View { Button(action: action) { Text(title).foregroundStyle(Look.accent).frame(minHeight: 46).padding(.horizontal, 8).contentShape(.rect) }.buttonStyle(.plain).padding(.horizontal, -8) }
}

/// A button for something that asks first. The question opens beside it.
struct AskButton: View {
    var title: String, red = true, question: String, words: String, yes: String
    var action: () -> Void
    @State private var asking = false
    var body: some View {
        Button(title, role: red ? .destructive : nil) { asking = true }
            .confirmationDialog(question, isPresented: $asking, titleVisibility: .visible) { Button(yes, role: .destructive, action: action) } message: { Text(words) }
    }
}

/// The one button that finishes a screen.
struct MainButton: View {
    @Environment(\.isEnabled) private var enabled
    var title: String
    var action: () -> Void
    var body: some View {
        Button(action: action) { Text(title).fontWeight(.semibold).foregroundStyle(enabled ? AnyShapeStyle(Look.onAccent) : AnyShapeStyle(Look.second)).frame(maxWidth: .infinity, minHeight: 38) }.buttonStyle(.glassProminent)
    }
}

/// The app's own colours behind a list or form.
extension View {
    func kharchlyPage() -> some View { scrollContentBackground(.hidden).background(Look.page) }
}

/// How much of something is used: what's spent, and what's held back behind it.
struct Tube: View {
    var whole: Paise, spent: Paise, held: Paise = 0, tint: Color = Look.accent
    var body: some View {
        GeometryReader { g in
            let unit = g.size.width / CGFloat(max(1, whole, spent + held))
            HStack(spacing: 2) {
                if spent > 0 { Capsule().fill(tint).frame(width: max(8, CGFloat(spent) * unit - (held > 0 ? 2 : 0))) }
                if held > 0 { Capsule().fill(Look.amber).frame(width: max(8, CGFloat(held) * unit)) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .frame(height: 9).background(.fill.tertiary, in: .capsule).clipShape(.capsule).accessibilityHidden(true)
    }
}

/// The app's number pad. Reacts as the finger lands, so fast typing never drops a digit.
struct Keypad: View {
    @Binding var raw: String
    /// An amount that was there before is replaced by the first digit.
    @Binding var fresh: Bool
    var height: CGFloat = 54
    @State private var taps = 0
    var body: some View {
        Grid(horizontalSpacing: 6, verticalSpacing: 4) {
            GridRow { key(.digit(1)); key(.digit(2)); key(.digit(3)) }
            GridRow { key(.digit(4)); key(.digit(5)); key(.digit(6)) }
            GridRow { key(.digit(7)); key(.digit(8)); key(.digit(9)) }
            GridRow { key(.dot); key(.digit(0)); key(.back) }
        }
        .sensoryFeedback(.impact(weight: .light), trigger: taps)
    }
    private func key(_ k: PadKey) -> some View {
        Button { raw = Money.press(fresh && k != .back ? "" : raw, k); fresh = false; taps += 1 } label: {
            Group {
                switch k {
                case .digit(let n): Text(String(n))
                case .dot: Text(".")
                case .back: Image(systemName: "delete.left").font(.title3)
                }
            }
            .font(.title).frame(maxWidth: .infinity, minHeight: 44, maxHeight: height).contentShape(.rect)
        }
        .buttonStyle(PadStyle())
        .buttonRepeatBehavior(k == .back ? .enabled : .disabled)
        .accessibilityLabel(name(k))
    }
    private func name(_ k: PadKey) -> String { switch k { case .digit(let n): String(n); case .dot: "Decimal point"; case .back: "Delete digit" } }
    private struct PadStyle: ButtonStyle {
        func makeBody(configuration: Configuration) -> some View { configuration.label.foregroundStyle(.primary).background(.fill.secondary.opacity(configuration.isPressed ? 1 : 0), in: .capsule) }
    }
}

struct AmountText: View {
    var raw: String, fresh = false
    @ScaledMetric(relativeTo: .largeTitle) private var size = 64
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            Text("₹").font(.system(size: size * 0.55, weight: .medium)).foregroundStyle(Look.second)
            Text(Money.shown(raw)).font(.system(size: size, weight: .semibold)).tracking(-1.5).foregroundStyle(raw.isEmpty ? AnyShapeStyle(Look.second) : AnyShapeStyle(.primary))
        }
        .lineLimit(1).minimumScaleFactor(0.4).padding(.horizontal, 14).background(.fill.tertiary.opacity(fresh ? 1 : 0), in: .rect(cornerRadius: 20))
        .accessibilityElement(children: .ignore).accessibilityLabel("Amount").accessibilityValue(Money.inr(Money.paise(raw)))
    }
}

/// Asks for one amount, such as the monthly budget.
struct AmountSheet: View {
    @Environment(\.dismiss) private var dismiss
    var title: String, hint: String, start: Paise, allowZero = false
    /// An amount above this can't be saved, and the button says why.
    var most = Paise.max, tooMuch = ""
    var action: (Paise) -> String
    var save: (Paise) -> Void
    @State private var raw = ""
    @State private var fresh = false
    var body: some View {
        let amount = Money.paise(raw)
        NavigationStack {
            VStack(spacing: 14) {
                AmountText(raw: raw, fresh: fresh).padding(.top, 8)
                Text(hint).font(.footnote).foregroundStyle(Look.second).multilineTextAlignment(.center)
                Keypad(raw: $raw, fresh: $fresh)
                MainButton(title: amount > most ? tooMuch : action(amount)) { save(amount); dismiss() }.disabled((amount == 0 && !allowZero) || amount > most)
            }
            .padding(.horizontal, 20).padding(.bottom, 12)
            .navigationTitle(title).navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel", systemImage: "xmark") { dismiss() }.tint(.primary) } }
        }
        .presentationDetents([.height(520)])
        .onAppear { raw = Money.raw(start); fresh = start > 0 }
    }
}
