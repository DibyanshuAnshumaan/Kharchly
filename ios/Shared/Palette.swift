import Observation
import SwiftUI
import UIKit

/// The colour of buttons, links and graphs. The same five as the web app.
enum Accent: String, CaseIterable, Identifiable {
    case indigo, blue, teal, rose, graphite
    var id: String { rawValue }
    var label: String { rawValue.capitalized }
    var color: Color { Self.made[self]! }
    /// Made once, so a list can see that a colour hasn't changed.
    private static let made: [Accent: Color] = [.indigo: Color(light: 0x5D60EF, dark: 0x818CF8), .blue: Color(light: 0x2563EB, dark: 0x60A5FA), .teal: Color(light: 0x0F7D74, dark: 0x2DD4BF), .rose: Color(light: 0xCF2168, dark: 0xF472B6), .graphite: Color(light: 0x2B333F, dark: 0xDCE1E8)]
}
/// How much glass, light and movement the app draws. The same three as in the web app.
enum Effects: String, CaseIterable, Identifiable {
    case auto, full, light
    var id: String { rawValue }
    var label: String { switch self { case .auto: "Automatic"; case .full: "Full"; case .light: "Light" } }
}
/// What the person picked that every screen draws with. Reading it in a view is enough for that view to follow a change.
@Observable final class Tone {
    enum Hours: String { case auto, h24 = "24", h12 = "12" }
    static let shared = Tone()
    var accent = Accent.indigo
    var hours = Hours.auto
    var effects = Effects.auto
    /// True in Low Power Mode and while the iPhone is hot. Its processor and graphics are held back then.
    var strained = false
    /// Draw only what's needed.
    var light: Bool { effects == .light || (effects == .auto && strained) }
}

/// The web app's colours, and Apple's own symbols in place of its icons.
enum Look {
    static var accent: Color { Tone.shared.accent.color }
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
        // Mixed once, because this is asked for again with everything that is drawn.
        let bright = make(light), dim = make(dark)
        self.init(uiColor: UIColor { $0.userInterfaceStyle == .dark ? dim : bright })
    }
}
