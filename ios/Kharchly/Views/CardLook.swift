import SwiftUI

/// How a credit card looks. The first three are given out in turn, until the person picks one.
struct CardLook: Identifiable {
    enum Pattern { case plain, rings, waves, lines }
    var id: String, name: String, base: Color, glow: Color, pattern: Pattern
    private init(_ id: String, _ name: String, _ base: UInt32, _ glow: UInt32, _ pattern: Pattern) { self.id = id; self.name = name; self.base = Color(light: base, dark: base); self.glow = Color(light: glow, dark: glow); self.pattern = pattern }

    // White text has to stay easy to read on the brightest corner of each.
    static let all = [
        CardLook("midnight", "Midnight", 0x16152C, 0x4F44C4, .plain), CardLook("lagoon", "Lagoon", 0x16152C, 0x0D6866, .plain), CardLook("plum", "Plum", 0x16152C, 0x84306A, .plain),
        CardLook("ocean", "Ocean", 0x071A33, 0x1A5AA6, .waves), CardLook("forest", "Forest", 0x0B1F17, 0x24603D, .lines), CardLook("sunset", "Sunset", 0x2A1230, 0xA23E28, .rings),
        CardLook("rose", "Rose", 0x2B0F1C, 0xA62C57, .rings), CardLook("copper", "Copper", 0x1E1411, 0x8A4F24, .waves), CardLook("graphite", "Graphite", 0x141619, 0x4B5260, .lines),
    ]
    @MainActor static func of(_ account: Account, _ store: Store) -> CardLook {
        if let chosen = all.first(where: { $0.id == account.card?.look }) { return chosen }
        let cards = store.data.accounts.filter { $0.isCard && !$0.archived }.stableSorted { $0.order < $1.order }
        return all[(cards.firstIndex { $0.id == account.id } ?? cards.count) % 3]
    }
}

/// The background alone, at any size.
struct CardBack: View {
    var look: CardLook
    var body: some View {
        GeometryReader { g in
            look.base.overlay(RadialGradient(colors: [look.glow, look.glow.opacity(0)], center: .topTrailing, startRadius: 0, endRadius: max(g.size.width, 1) * 1.08))
                .overlay { if look.pattern != .plain { pattern } }
        }
        .accessibilityHidden(true)
    }
    /// Quiet enough to read across.
    private var pattern: some View {
        Canvas { c, size in
            var p = Path()
            let w = size.width, h = size.height
            switch look.pattern {
            case .plain: break
            case .rings: for i in 1...7 { let r = h * 0.24 * CGFloat(i); p.addEllipse(in: CGRect(x: w * 0.94 - r, y: h * 0.04 - r, width: r * 2, height: r * 2)) }
            case .waves:
                for i in 0..<7 {
                    let y = h * (0.42 + 0.1 * CGFloat(i))
                    p.move(to: CGPoint(x: 0, y: y + h * 0.06))
                    p.addCurve(to: CGPoint(x: w, y: y - h * 0.16), control1: CGPoint(x: w * 0.34, y: y - h * 0.3), control2: CGPoint(x: w * 0.62, y: y + h * 0.34))
                }
            case .lines: for i in 0..<9 { let x = w * (0.5 + 0.085 * CGFloat(i)); p.move(to: CGPoint(x: x, y: 0)); p.addLine(to: CGPoint(x: x - h * 0.75, y: h)) }
            }
            c.stroke(p, with: .color(.white.opacity(0.055)), lineWidth: max(0.7, h / 130))
        }
    }
}

/// A small copy of the card, in place of a symbol.
struct MiniCard: View {
    var look: CardLook
    @ScaledMetric(relativeTo: .body) private var width = 38
    var body: some View { CardBack(look: look).frame(width: width, height: width * 0.66).clipShape(.rect(cornerRadius: width * 0.16)).accessibilityHidden(true) }
}

/// Nine small cards to choose from.
struct CardLookPicker: View {
    var chosen: String
    var pick: (String) -> Void
    var body: some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 12), count: 3), spacing: 14) {
            ForEach(CardLook.all) { l in
                let on = l.id == chosen
                Button { pick(l.id) } label: {
                    VStack(spacing: 6) {
                        CardBack(look: l).aspectRatio(1.55, contentMode: .fit).clipShape(.rect(cornerRadius: 12))
                            .overlay { if on { Image(systemName: "checkmark").font(.headline).foregroundStyle(.white) } }
                            .padding(3).overlay { if on { RoundedRectangle(cornerRadius: 15).strokeBorder(Look.accent, lineWidth: 2) } }
                        Text(l.name).font(.caption).fontWeight(on ? .semibold : .regular).foregroundStyle(on ? AnyShapeStyle(.primary) : AnyShapeStyle(Look.second))
                    }
                    .contentShape(.rect)
                }
                .buttonStyle(.plain).accessibilityLabel(l.name).accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(.vertical, 6)
    }
}
