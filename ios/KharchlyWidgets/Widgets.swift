import AppIntents
import SwiftUI
import WidgetKit

@main
struct KharchlyWidgets: WidgetBundle {
    var body: some Widget { SafeWidget(); UsualWidget(); BillsWidget(); AddControl() }
}

struct Moment: TimelineEntry {
    var date: Date
    var glance: Glance?
    var just: Tap?
    var today: ISODate { Dates.today(date) }
    var hour: Int { Calendar.current.component(.hour, from: date) }
    /// Made-up numbers, for the gallery.
    static let sample: Moment = {
        let today = Dates.today(), note = { (id: String, amount: Paise, symbol: String, color: String) in Glance.Usual(id: id, note: id, amount: amount, symbol: symbol, color: color) }
        let usual = [note("Chai", 1500, "cup.and.saucer", "orange"), note("Metro", 4000, "tram", "blue"), note("Lunch", 12000, "fork.knife", "orange"), note("Groceries", 45000, "cart", "green")]
        return Moment(date: Date(), glance: Glance(days: [.init(date: today, spent: 1_240_000, held: 100_000, daysLeft: 9, budget: 2_000_000)],
            bills: [.init(id: "a", name: "Wi-Fi", symbol: "wifi", color: "blue", date: Dates.add(today, days: 2), auto: false, amount: 79900), .init(id: "b", name: "Phone", symbol: "iphone", color: "violet", date: Dates.add(today, days: 5), auto: false, amount: 29900), .init(id: "c", name: "Rent", symbol: "house", color: "violet", date: Dates.add(today, days: 9), auto: true, amount: 800_000)],
            usual: [usual, usual, usual, usual]))
    }()
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Moment { .sample }
    func getSnapshot(in context: Context, completion: @escaping (Moment) -> Void) { let now = Date(); completion(context.isPreview ? .sample : Moment(date: now, glance: Shelf.load(), just: Shelf.justAdded(now))) }
    /// One for now, and one for each time something changes by itself: Undo ends, the next part of the day, midnight.
    func getTimeline(in context: Context, completion: @escaping (Timeline<Moment>) -> Void) {
        let now = Date(), glance = Shelf.load(), just = Shelf.justAdded(now), calendar = Calendar.current
        var out = [Moment(date: now, glance: glance, just: just)]
        if let just { out.append(Moment(date: Date(timeIntervalSince1970: Double(just.at) / 1000 + Shelf.undoTime), glance: glance)) }
        for n in 0..<4 {
            guard let day = calendar.date(byAdding: .day, value: n, to: calendar.startOfDay(for: now)) else { continue }
            for hour in [0] + Glance.turns { if let at = calendar.date(bySettingHour: hour, minute: 0, second: 0, of: day), at > (out.last?.date ?? now) { out.append(Moment(date: at, glance: glance)) } }
        }
        completion(Timeline(entries: out, policy: .atEnd))
    }
}

struct SafeWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "safe", provider: Provider()) { SafeView(at: $0).containerBackground(Look.card, for: .widget).widgetURL(URL(string: "kharchly://home")) }
            .configurationDisplayName("Safe to Spend").description("What you can spend today and still stay in budget.")
            .supportedFamilies([.systemSmall, .accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}
private struct SafeView: View {
    @Environment(\.widgetFamily) private var family
    var at: Moment
    var body: some View {
        let day = at.glance?.day(at.today), hidden = at.glance?.hidden == true
        switch family {
        case .accessoryInline: Text(hidden || day == nil ? "Open Kharchly" : day!.safe.map { "\(Money.inr($0)) safe today" } ?? "\(Money.inr(day!.spent)) spent")
        case .accessoryCircular:
            if let day, !hidden, let b = day.budget, b > 0 {
                Gauge(value: max(0, min(1, Double(b - day.spent) / Double(b)))) { Text("Safe") } currentValueLabel: { Text(Money.short(day.safe ?? 0)).minimumScaleFactor(0.5) }.gaugeStyle(.accessoryCircularCapacity).privacySensitive()
            } else { ZStack { AccessoryWidgetBackground(); Image(systemName: hidden ? "lock" : "wallet.bifold") } }
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                if let day, !hidden {
                    Text(day.budget == nil ? "Spent in \(Dates.monthName(day.date))" : "Safe today").font(.caption).widgetAccentable()
                    Text(Money.inr(day.safe ?? day.spent)).font(.title3.weight(.semibold)).minimumScaleFactor(0.6).lineLimit(1).privacySensitive()
                    if let b = day.budget, b > 0 { Gauge(value: max(0, min(1, Double(day.spent) / Double(b)))) { EmptyView() }.gaugeStyle(.accessoryLinearCapacity) }
                } else { Label("Open Kharchly", systemImage: hidden ? "lock" : "wallet.bifold").font(.caption) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        default:
            if hidden { FaceNote.locked } else if let day { SafeFace(day: day) } else { FaceNote.old }
        }
    }
}

struct UsualWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "usual", provider: Provider()) { UsualView(at: $0).containerBackground(Look.card, for: .widget).widgetURL(URL(string: "kharchly://add")) }
            .configurationDisplayName("Quick Add").description("Add what you usually buy with one tap, without opening the app.")
            .supportedFamilies([.systemSmall, .systemMedium])
    }
}
private struct UsualView: View {
    @Environment(\.widgetFamily) private var family
    var at: Moment
    var body: some View {
        if let g = at.glance { UsualFace(list: g.usual(at: at.hour), wide: family == .systemMedium, hidden: g.hidden, just: at.just) } else { FaceNote.old }
    }
}

struct BillsWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "bills", provider: Provider()) { BillsWidgetView(at: $0).containerBackground(Look.card, for: .widget).widgetURL(URL(string: "kharchly://bills")) }
            .configurationDisplayName("Upcoming Bills").description("What's due next, and what is late.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
    }
}
private struct BillsWidgetView: View {
    @Environment(\.widgetFamily) private var family
    var at: Moment
    var body: some View {
        let hidden = at.glance?.hidden == true, bills = at.glance?.bills(on: at.today) ?? []
        if family == .accessoryRectangular {
            VStack(alignment: .leading, spacing: 1) {
                if let b = bills.first, !hidden { Text(BillsFace.when(b.date, at.today)).font(.caption).widgetAccentable(); Text(b.name).font(.headline).lineLimit(1); if let a = b.amount { Text(Money.inr(a)).font(.caption).privacySensitive() } } else { Label(hidden ? "Open Kharchly" : "Nothing due soon", systemImage: hidden ? "lock" : "calendar").font(.caption) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        } else if hidden { FaceNote.locked } else if at.glance == nil { FaceNote.old } else { BillsFace(bills: bills, today: at.today, wide: family == .systemMedium) }
    }
}

/// A button for Control Centre, the Lock Screen and the Action button.
struct AddControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "add") { ControlWidgetButton(action: OpenQuickAdd()) { Label("Add Expense", systemImage: "plus.circle") } }
            .displayName("Add Expense").description("Opens Kharchly on Quick Add.")
    }
}
