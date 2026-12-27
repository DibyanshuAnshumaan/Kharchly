import SwiftUI
import UIKit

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

/// "14:05" the way the person likes it, or in the iPhone's own way of writing it.
@MainActor enum Clock {
    private static var known: [String: String] = [:]
    static func text(_ time: String) -> String {
        switch Tone.shared.hours {
        case .h24: return time
        case .h12: let h = Int(time.prefix(2)) ?? 0; return "\(h % 12 == 0 ? 12 : h % 12)\(time.dropFirst(2)) \(h < 12 ? "am" : "pm")"
        case .auto:
            // Kept, because writing a time out is slow and lists hold many.
            if let t = known[time] { return t }
            let t = Dates.moment("2026-01-01", time).formatted(date: .omitted, time: .shortened); known[time] = t
            return t
        }
    }
    /// In case the iPhone was switched between 12 and 24 hours.
    static func forget() { known = [:] }
    /// For the iPhone's own calendars and clocks.
    static var locale: Locale {
        let hours = Tone.shared.hours
        if hours == .auto { return .autoupdatingCurrent }
        var parts = Locale.Components(locale: .current); parts.hourCycle = hours == .h24 ? .zeroToTwentyThree : .oneToTwelve
        return Locale(components: parts)
    }
}
/// The person's own look: colour, text size and clock. For the app, and for the cover over it.
struct Dressed: ViewModifier {
    @Environment(\.dynamicTypeSize) private var phone
    var text: TextSize
    func body(content: Content) -> some View { content.tint(Look.accent).environment(\.locale, Clock.locale).dynamicTypeSize(size ?? phone) }
    private var size: DynamicTypeSize? { switch text { case .auto: nil; case .small: .small; case .standard: .large; case .large: .xLarge; case .larger: .xxxLarge } }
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
    /// Says the day too, where it isn't in a heading above.
    var dated = false, icon = true
    var body: some View {
        let category = store.index.categories[entry.categoryId] ?? .unknown, back = store.paidBack[entry.id] ?? 0
        HStack(spacing: 12) {
            if icon { IconBadge(icon: category.icon, color: category.color) }
            VStack(alignment: .leading, spacing: 1) {
                Text(entry.note.isEmpty ? category.name : entry.note).lineLimit(1)
                let detail = details(category, back)
                if !detail.isEmpty { Text(detail).font(.subheadline).foregroundStyle(Look.second).lineLimit(1) }
            }
            Spacer(minLength: 8)
            if icon, !store.receipts.of(entry.id).isEmpty { Image(systemName: "paperclip").font(.footnote).foregroundStyle(Look.second).accessibilityLabel("Has a receipt") }
            Text(Money.inr(entry.amount - back))
        }
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
    }
    private func details(_ category: Category, _ back: Paise) -> String {
        var parts: [String] = []
        if !entry.note.isEmpty, entry.note.lowercased() != category.name.lowercased() { parts.append(category.name) }
        if dated { parts.append(Dates.day(entry.date, today: store.today)) } else if let time = entry.time { parts.append(Clock.text(time)) }
        if let friend = entry.paidBy { parts.append("\(store.index.people[friend] ?? "A friend") paid") }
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
        let label = Text(title).fontWeight(.semibold).foregroundStyle(enabled ? AnyShapeStyle(Look.onAccent) : AnyShapeStyle(Look.second)).frame(maxWidth: .infinity, minHeight: 38)
        if Tone.shared.light { Button(action: action) { label }.buttonStyle(.borderedProminent).buttonBorderShape(.capsule) } else { Button(action: action) { label }.buttonStyle(.glassProminent) }
    }
}

/// The app's own colours behind a list or form.
extension View {
    func kharchlyPage() -> some View { scrollContentBackground(.hidden).background(Look.page).edges() }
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

/// A part of a page that keeps itself up to date. What only this part reads can then change without going through the whole page.
struct Apart<Content: View>: View {
    @ViewBuilder var content: () -> Content
    var body: some View { content() }
}
/// The amount being typed. Kept out of the page's own state, so that a digit draws the number and the button again, and nothing else.
@Observable final class Typed {
    var raw = ""
    /// An amount that was there before is replaced by the first digit.
    var fresh = false
    var amount: Paise { Money.paise(raw) }
    func start(_ paise: Paise) { raw = Money.raw(paise); fresh = paise > 0 }
}
/// Counts the taps on number keys, for the vibration.
@Observable private final class Taps { var count = 0 }

/// The app's number pad. Reacts as the finger lands, so fast typing never drops a digit.
struct Keypad: View {
    @Environment(Store.self) private var store
    var typed: Typed
    var height: CGFloat = 54
    @State private var taps = Taps()
    var body: some View {
        Grid(horizontalSpacing: 6, verticalSpacing: 4) {
            GridRow { key(.digit(1)); key(.digit(2)); key(.digit(3)) }
            GridRow { key(.digit(4)); key(.digit(5)); key(.digit(6)) }
            GridRow { key(.digit(7)); key(.digit(8)); key(.digit(9)) }
            GridRow { key(.dot); key(.digit(0)); key(.back) }
        }
        .background { Apart { Color.clear.sensoryFeedback(.impact(weight: .light), trigger: taps.count) { _, _ in store.data.settings.buzz } } }
    }
    private func key(_ k: PadKey) -> some View {
        Button { typed.raw = Money.press(typed.fresh && k != .back ? "" : typed.raw, k); if typed.fresh { typed.fresh = false }; taps.count += 1 } label: {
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
    @State private var typed = Typed()
    var body: some View {
        NavigationStack {
            VStack(spacing: 14) {
                Apart { AmountText(raw: typed.raw, fresh: typed.fresh) }.padding(.top, 8)
                Text(hint).font(.footnote).foregroundStyle(Look.second).multilineTextAlignment(.center)
                Keypad(typed: typed)
                Apart {
                    let amount = typed.amount
                    MainButton(title: amount > most ? tooMuch : action(amount)) { save(typed.amount); dismiss() }.disabled((amount == 0 && !allowZero) || amount > most)
                }
            }
            .padding(.horizontal, 20).padding(.bottom, 12)
            .navigationTitle(title).navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel", systemImage: "xmark") { dismiss() }.tint(.primary) } }
        }
        .presentationDetents([.height(520)])
        .onAppear { typed.start(start) }
    }
}
