import AppIntents
import SwiftUI
import WidgetKit

/// How the widgets look. The app shows the same faces when it explains them.
struct FaceHead: View {
    var title: String
    var body: some View {
        HStack(spacing: 6) { Text(title).font(.footnote.weight(.semibold)).foregroundStyle(Look.second).lineLimit(1); Spacer(minLength: 0) }
    }
}
/// Said in place of numbers: the app is locked, or hasn't been opened yet.
struct FaceNote: View {
    var symbol: String, text: String
    var body: some View {
        VStack(alignment: .leading, spacing: 8) { Image(systemName: symbol).font(.title3).foregroundStyle(Look.accent); Text(text).font(.footnote).foregroundStyle(Look.second) }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
    static let locked = FaceNote(symbol: "lock", text: "Amounts are hidden while App Lock is on. Tap to open Kharchly.")
    static let old = FaceNote(symbol: "wallet.bifold", text: "Open Kharchly to bring this up to date.")
}
struct FaceBar: View {
    var part: Double, tint: Color
    var body: some View {
        GeometryReader { g in Capsule().fill(.fill.secondary).overlay(alignment: .leading) { if part > 0 { Capsule().fill(tint).frame(width: max(6, g.size.width * min(1, part))) } } }.frame(height: 6).widgetAccentable().accessibilityHidden(true)
    }
}

struct SafeFace: View {
    var day: Glance.Day
    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            FaceHead(title: day.budget == nil ? "Spent in \(Dates.monthName(day.date))" : "Safe today")
            Spacer(minLength: 0)
            Text(Money.inr(day.safe ?? day.spent)).font(.system(size: 36, weight: .semibold)).tracking(-1).lineLimit(1).minimumScaleFactor(0.45).foregroundStyle((day.left ?? 0) < 0 ? AnyShapeStyle(Look.danger) : AnyShapeStyle(.primary)).privacySensitive()
            Text(words).font(.caption).foregroundStyle(Look.second).lineLimit(2).minimumScaleFactor(0.85).privacySensitive()
            if let b = day.budget, b > 0 { FaceBar(part: Double(day.spent) / Double(b), tint: day.spent > b ? Look.danger : Look.accent).padding(.top, 5) }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .accessibilityElement(children: .combine)
    }
    private var words: String {
        guard let left = day.left else { return "Set a budget to see what's safe" }
        return left < 0 ? "\(Money.inr(-left)) over budget" : "\(Money.inr(left)) left, \(day.daysLeft == 1 ? "last day" : "\(day.daysLeft) days")"
    }
}

struct BillsFace: View {
    var bills: [Glance.Bill], today: ISODate, wide: Bool
    var body: some View {
        if wide {
            VStack(alignment: .leading, spacing: 9) {
                FaceHead(title: "Upcoming bills")
                if bills.isEmpty { Text("Nothing due soon").font(.subheadline).foregroundStyle(Look.second) }
                ForEach(bills.prefix(3)) { b in
                    HStack(spacing: 10) {
                        Image(systemName: b.symbol).font(.footnote).foregroundStyle(Look.color(b.color)).frame(width: 28, height: 28).background(.fill.tertiary, in: .circle)
                        Text(b.name).font(.subheadline).lineLimit(1)
                        Spacer(minLength: 6)
                        Text(Self.when(b.date, today)).font(.caption).foregroundStyle(tint(b)).lineLimit(1)
                        if let a = b.amount { Text(Money.inr(a)).font(.subheadline.weight(.medium)).lineLimit(1).privacySensitive() }
                    }
                    .accessibilityElement(children: .combine)
                }
                Spacer(minLength: 0)
            }
        } else {
            VStack(alignment: .leading, spacing: 3) {
                FaceHead(title: "Next bill")
                Spacer(minLength: 0)
                if let b = bills.first {
                    Text(b.name).font(.headline).lineLimit(2)
                    if let a = b.amount { Text(Money.inr(a)).font(.title2.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.6).privacySensitive() }
                    Text(Self.when(b.date, today)).font(.caption).foregroundStyle(tint(b))
                } else { Text("Nothing due soon").font(.headline) }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).accessibilityElement(children: .combine)
        }
    }
    private func tint(_ b: Glance.Bill) -> Color { b.date < today ? Look.danger : b.date == today ? Look.warn : Look.second }
    static func when(_ date: ISODate, _ today: ISODate) -> String {
        let n = Dates.gap(today, date)
        return n < 0 ? "Overdue" : n == 0 ? "Today" : n == 1 ? "Tomorrow" : n < 7 ? "In \(n) days" : Dates.short(date, today: today)
    }
}

/// The usual expenses, each added with one tap. The one just added offers Undo.
struct UsualFace: View {
    var list: [Glance.Usual], wide: Bool, hidden: Bool
    var just: Tap?
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                Text("Add again").font(.footnote.weight(.semibold)).foregroundStyle(Look.second)
                Spacer(minLength: 0)
                SwiftUI.Link(destination: URL(string: "kharchly://add")!) { Image(systemName: "plus").font(.footnote.weight(.bold)).foregroundStyle(Look.onAccent).frame(width: 28, height: 28).background(Look.accent, in: .circle) }.accessibilityLabel("Add expense")
            }
            let some = Array(list.prefix(wide ? 4 : 2))
            if some.isEmpty { Text("Expenses you add often show up here, ready to add with one tap.").font(.footnote).foregroundStyle(Look.second); Spacer(minLength: 0) } else {
                Grid(horizontalSpacing: 8, verticalSpacing: 8) {
                    ForEach(0..<((some.count + (wide ? 1 : 0)) / (wide ? 2 : 1)), id: \.self) { row in
                        GridRow { ForEach(0..<(wide ? 2 : 1), id: \.self) { col in let i = row * (wide ? 2 : 1) + col; if i < some.count { tile(some[i]) } else { Color.clear } } }
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
    @ViewBuilder private func tile(_ u: Glance.Usual) -> some View {
        if let just, just.usual.id == u.id {
            Button(intent: TakeBack(just.id)) { label("checkmark", Look.good, "Added", "Undo") }.buttonStyle(.plain).accessibilityLabel("Undo \(u.note)")
        } else {
            Button(intent: AddUsual(u.id)) { label(u.symbol, Look.color(u.color), u.note, hidden ? "Tap to add" : Money.inr(u.amount)) }.buttonStyle(.plain).accessibilityLabel("Add \(u.note)\(hidden ? "" : ", \(Money.inr(u.amount))")")
        }
    }
    private func label(_ symbol: String, _ tint: Color, _ title: String, _ detail: String) -> some View {
        HStack(spacing: 8) {
            Image(systemName: symbol).font(.footnote.weight(.medium)).foregroundStyle(tint).frame(width: 20)
            VStack(alignment: .leading, spacing: 0) { Text(title).font(.footnote.weight(.medium)); Text(detail).font(.caption).foregroundStyle(Look.second) }.lineLimit(1)
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 10).frame(maxWidth: .infinity, maxHeight: .infinity).background(.fill.tertiary, in: .rect(cornerRadius: 14)).contentShape(.rect)
    }
}
