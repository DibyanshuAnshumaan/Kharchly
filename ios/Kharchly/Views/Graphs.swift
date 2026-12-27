import SwiftUI

// The graphs are drawn as plain shapes. That takes a fraction of the time and memory of a chart library, and Home shows one every time it opens.

/// Reads a graph with a finger that moves sideways. Up and down still scrolls the page.
private struct Scrub: UIGestureRecognizerRepresentable {
    /// Where the finger is, or nothing once it lifts.
    var move: (CGFloat?) -> Void
    final class Coordinator: NSObject, UIGestureRecognizerDelegate {
        func gestureRecognizerShouldBegin(_ g: UIGestureRecognizer) -> Bool { guard let p = g as? UIPanGestureRecognizer else { return true }; let v = p.velocity(in: p.view); return abs(v.x) > abs(v.y) }
    }
    func makeCoordinator(converter: CoordinateSpaceConverter) -> Coordinator { Coordinator() }
    func makeUIGestureRecognizer(context: Context) -> UIPanGestureRecognizer { let g = UIPanGestureRecognizer(); g.delegate = context.coordinator; g.maximumNumberOfTouches = 1; return g }
    func handleUIGestureRecognizerAction(_ g: UIPanGestureRecognizer, context: Context) {
        switch g.state { case .began, .changed: move(context.converter.localLocation.x); default: move(nil) }
    }
}
private extension View {
    /// Drag along a month to read a day, or tap one. Tapping it again lets go. `day` counts from 1.
    func reads(_ day: Binding<Int?>, through: Int, at: @escaping (CGFloat) -> Int) -> some View {
        contentShape(.rect)
            .gesture(Scrub { x in day.wrappedValue = x.map { max(1, min(through, at($0))) } })
            .onTapGesture { p in let d = max(1, min(through, at(p.x))); day.wrappedValue = day.wrappedValue == d ? nil : d }
            .sensoryFeedback(.selection, trigger: day.wrappedValue) { _, new in new != nil }
            .accessibilityElement(children: .ignore)
            .accessibilityAdjustableAction { way in let now = day.wrappedValue ?? through; day.wrappedValue = max(1, min(through, way == .increment ? now + 1 : now - 1)) }
    }
}

/// This month's spending as it adds up, beside the month before. Drag along it to read a day.
struct SpendChart: View, Equatable {
    /// The same expenses draw the same graph.
    nonisolated static func == (a: SpendChart, b: SpendChart) -> Bool { a.month == b.month && a.today == b.today && a.entries == b.entries }
    var entries: [Entry], month: MonthKey, today: ISODate
    /// Opens Insights.
    var more: () -> Void
    @State private var day: Int?
    @State private var width: CGFloat = 1
    private static let edge: CGFloat = 5

    var body: some View {
        let length = Dates.length(month), through = month == Dates.month(today) ? Dates.parts(today).d : length, previous = Dates.shift(month, -1)
        let now = Array(Budget.running(entries, month).prefix(through)), against = Budget.compare(entries, month, today: today), old = against == nil ? [] : Array(Budget.running(entries, previous).prefix(length))
        let at = day.map { max(1, min(through, $0)) }, name = Dates.monthName(previous), accent = Look.accent
        VStack(alignment: .leading, spacing: 10) {
            HStack { Text("Spending").font(.headline).accessibilityAddTraits(.isHeader); Spacer(); TextButton(title: "Insights", action: more) }.padding(.bottom, -14)
            ViewThatFits(in: .horizontal) { HStack { head(at, now, old, against, name) }; VStack(alignment: .leading) { head(at, now, old, against, name) } }.font(.subheadline)
            Canvas { c, size in
                let top = Double(max(now.last ?? 0, old.last ?? 0, 1)) * 1.04, w = size.width - Self.edge * 2, h = size.height - Self.edge * 2
                func spot(_ i: Int, _ v: Paise) -> CGPoint { CGPoint(x: Self.edge + w * CGFloat(i) / CGFloat(max(1, length - 1)), y: Self.edge + h * CGFloat(1 - Double(v) / top)) }
                if old.count > 1 { c.stroke(Self.smooth(old.enumerated().map { spot($0.offset, $0.element) }), with: .color(Look.second), style: StrokeStyle(lineWidth: 1.2, dash: [2, 4])) }
                let points = now.enumerated().map { spot($0.offset, $0.element) }
                if points.count > 1 {
                    let line = Self.smooth(points); var area = line
                    area.addLine(to: CGPoint(x: points.last!.x, y: size.height)); area.addLine(to: CGPoint(x: points[0].x, y: size.height)); area.closeSubpath()
                    c.fill(area, with: .linearGradient(Gradient(colors: [accent.opacity(0.28), accent.opacity(0.02)]), startPoint: .zero, endPoint: CGPoint(x: 0, y: size.height)))
                    c.stroke(line, with: .color(accent), style: StrokeStyle(lineWidth: 2.4, lineCap: .round, lineJoin: .round))
                }
                let lead = points[(at ?? through) - 1]
                if at != nil { c.stroke(Path { $0.move(to: CGPoint(x: lead.x, y: 0)); $0.addLine(to: CGPoint(x: lead.x, y: size.height)) }, with: .color(Look.second.opacity(0.4)), lineWidth: 1) }
                c.fill(Path(ellipseIn: CGRect(x: lead.x - 5, y: lead.y - 5, width: 10, height: 10)), with: .color(accent))
            }
            .frame(height: 120).onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
            .reads($day, through: through) { x in Int(((x - Self.edge) / max(1, width - Self.edge * 2) * CGFloat(length - 1)).rounded()) + 1 }
            .accessibilityLabel("Spending so far").accessibilityValue("\(Money.inr(now[(at ?? through) - 1])) by \(Dates.short(Dates.dayIn(month, at ?? through), today: today))")
            HStack { Text("1 \(Dates.monthName(month).prefix(3))"); Spacer(); Text("\(length)") }.font(.caption).foregroundStyle(Look.second).padding(.top, -4).accessibilityHidden(true)
        }
    }
    @ViewBuilder private func head(_ at: Int?, _ now: [Paise], _ old: [Paise], _ against: Budget.Comparison?, _ name: String) -> some View {
        if let at {
            Text("\(at) \(Dates.monthName(month).prefix(3))").fontWeight(.semibold)
            Spacer(minLength: 0)
            HStack(spacing: 4) { Text(Money.inr(now[at - 1])).fontWeight(.semibold); if !old.isEmpty { Text("· \(name.prefix(3)) \(Money.inr(old[min(at, old.count) - 1]))").foregroundStyle(Look.second) } }
        } else if let a = against { Text(a.now == a.before ? "Same as \(name)" : "\(Money.inr(abs(a.now - a.before))) \(a.now > a.before ? "more" : "less") than \(name)").foregroundStyle(Look.second) }
    }
    /// A line through the points that never dips below or jumps above them, so it can't suggest an amount that wasn't there.
    static func smooth(_ p: [CGPoint]) -> Path {
        var path = Path()
        guard p.count > 1 else { return path }
        let slope = zip(p, p.dropFirst()).map { a, b in (b.y - a.y) / (b.x - a.x) }
        func tilt(_ i: Int) -> CGFloat { if i == 0 { return slope[0] }; if i == p.count - 1 { return slope[i - 1] }; let a = slope[i - 1], b = slope[i]; return a * b <= 0 ? 0 : 2 * a * b / (a + b) }
        path.move(to: p[0])
        for i in 1..<p.count {
            let a = p[i - 1], b = p[i], third = (b.x - a.x) / 3
            path.addCurve(to: b, control1: CGPoint(x: a.x + third, y: a.y + tilt(i - 1) * third), control2: CGPoint(x: b.x - third, y: b.y - tilt(i) * third))
        }
        return path
    }
}

/// Where the month went, as parts of a ring.
struct Ring: View {
    var parts: [(color: Color, amount: Paise)]
    var body: some View {
        let whole = Double(max(1, parts.reduce(0) { $0 + $1.amount }))
        Canvas { c, size in
            let r = min(size.width, size.height) / 2, thick = r * 0.24, middle = CGPoint(x: size.width / 2, y: size.height / 2), gap = parts.count > 1 ? 2.5 / (r - thick / 2) : 0
            var from = -Double.pi / 2
            for p in parts {
                let turn = Double(p.amount) / whole * 2 * .pi, to = from + turn
                // The gap comes off both sides, and even the smallest part keeps a sliver.
                let cut = min(gap / 2, turn * 0.3)
                c.stroke(Path { $0.addArc(center: middle, radius: r - thick / 2, startAngle: .radians(from + cut), endAngle: .radians(to - cut), clockwise: false) }, with: .color(p.color), lineWidth: thick)
                from = to
            }
        }
    }
}

/// Spending on each day. Drag along it to read one.
struct DayBars: View {
    var days: [Paise], month: MonthKey, through: Int
    @State private var day: Int?
    @State private var width: CGFloat = 1
    var body: some View {
        let at = day.map { max(1, min(through, $0)) }, accent = Look.accent, count = days.count
        let text = at.map { "\($0) \(Dates.monthName(month).prefix(3)): \(Money.inr(days[$0 - 1]))" } ?? "\(Money.inr(days.prefix(through).reduce(0, +) / max(1, through) / 100 * 100)) a day on average"
        VStack(alignment: .leading, spacing: 8) {
            Text(text).font(.subheadline).foregroundStyle(at == nil ? AnyShapeStyle(Look.second) : AnyShapeStyle(.primary))
            Canvas { c, size in
                let top = Double(max(1, days.max() ?? 1)), slot = size.width / CGFloat(count), wide = min(8, slot * 0.62)
                for (i, v) in days.enumerated() where v > 0 {
                    let tall = max(4, size.height * CGFloat(Double(v) / top))
                    c.fill(Path(roundedRect: CGRect(x: slot * (CGFloat(i) + 0.5) - wide / 2, y: size.height - tall, width: wide, height: tall), cornerRadius: min(3, wide / 2)), with: .color(at == nil || at == i + 1 ? accent : accent.opacity(0.28)))
                }
            }
            .frame(height: 110).onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
            .reads($day, through: through) { x in Int(x / max(1, width) * CGFloat(count)) + 1 }
            .accessibilityLabel("Spending on each day").accessibilityValue(text)
            HStack(spacing: 0) { ForEach(0..<count, id: \.self) { i in Text(i % 7 == 0 ? "\(i + 1)" : "").fixedSize().frame(maxWidth: .infinity) } }.font(.caption).foregroundStyle(Look.second).accessibilityHidden(true)
        }
    }
}
