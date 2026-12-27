import Foundation

/// What the widgets may know: a few numbers for each of the next days, worked out ahead by the app. Widgets run on their
/// own and never see the expenses themselves.
struct Glance: Codable, Equatable {
    struct Day: Codable, Equatable {
        var date: ISODate, spent: Paise, held: Paise, daysLeft: Int
        var budget: Paise?
        /// Left in the month's budget, before bills still to come.
        var left: Paise? { budget.map { $0 - spent } }
        /// The same rule as in the app.
        var safe: Paise? { left.map { l in let free = l - held; return free > 0 ? free / max(1, daysLeft) / 100 * 100 : 0 } }
    }
    struct Bill: Codable, Equatable, Identifiable {
        var id: String, name: String, symbol: String, color: String, date: ISODate
        /// One that adds itself is gone once its day has passed. Others stay, as overdue.
        var auto: Bool
        var amount: Paise?
    }
    /// An expense that is added again and again.
    struct Usual: Codable, Equatable, Identifiable {
        /// 0 while amounts are hidden. The app looks it up then.
        var id: String, note: String, amount: Paise, symbol: String, color: String
    }
    /// App Lock is on, and the person hasn't allowed amounts in widgets.
    var hidden = false
    /// The colour chosen in the app.
    var accent = "indigo"
    var days: [Day] = [], bills: [Bill] = []
    /// What is usually bought in the morning, around midday, in the evening and at night.
    var usual: [[Usual]] = []

    static let times = ["08:30", "13:00", "18:00", "22:00"]
    /// The hours at which the next part of the day begins.
    static let turns = [5, 11, 16, 21]
    static func part(_ hour: Int) -> Int { switch hour { case 5..<11: 0; case 11..<16: 1; case 16..<21: 2; default: 3 } }

    func day(_ date: ISODate) -> Day? { days.first { $0.date == date } }
    func bills(on date: ISODate) -> [Bill] { bills.filter { !($0.auto && $0.date < date) } }
    func usual(at hour: Int) -> [Usual] { let n = Self.part(hour); return n < usual.count ? usual[n] : [] }
    /// With what was tapped in a widget since the app last looked.
    func adding(_ taps: [Tap]) -> Glance {
        var g = self
        for t in taps { for i in g.days.indices where g.days[i].date >= t.date && Dates.month(g.days[i].date) == Dates.month(t.date) { g.days[i].spent += t.usual.amount } }
        return g
    }
}

/// One expense added from a widget, waiting for the app to take it in.
struct Tap: Codable, Equatable, Identifiable { var id: String, usual: Glance.Usual, date: ISODate, time: String, at: Int }

/// The folder that the app and its widgets share. Every tap is a file of its own, so the two never write over each other.
enum Shelf {
    static let group = "group.com.dibyanshuanshumaan.kharchly"
    /// Without the group, as in an unsigned test build, a folder of the app's own does.
    static var folder: URL = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) ?? .applicationSupportDirectory.appending(path: "Shelf")
    private static var glance: URL { folder.appending(path: "glance.json") }
    private static var last: URL { folder.appending(path: "last.json") }
    private static var inbox: URL { folder.appending(path: "inbox") }

    private static func write(_ value: some Encodable, to file: URL) {
        try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? JSONEncoder().encode(value).write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
    private static func read<T: Decodable>(_ type: T.Type, _ file: URL) -> T? { (try? Data(contentsOf: file)).flatMap { try? JSONDecoder().decode(type, from: $0) } }
    private static func names() -> [String] { ((try? FileManager.default.contentsOfDirectory(atPath: inbox.path)) ?? []).sorted() }

    static func save(_ g: Glance) { write(g, to: glance) }
    /// As the app left it, along with anything tapped since.
    static func load() -> Glance? {
        guard let g = read(Glance.self, glance) else { return nil }
        if let a = Accent(rawValue: g.accent), Tone.shared.accent != a { Tone.shared.accent = a }
        return g.adding(taps())
    }

    static func taps() -> [Tap] { names().filter { $0.hasPrefix("add-") }.compactMap { read(Tap.self, inbox.appending(path: $0)) }.sorted { $0.at < $1.at } }
    /// Taps taken back after the app had already added them.
    static func undone() -> [String] { names().filter { $0.hasPrefix("undo-") }.map { String($0.dropFirst(5)) } }
    /// Adds one of the usual expenses. Gives nothing when it isn't one any more.
    @discardableResult static func add(_ key: String, now: Date = Date()) -> Tap? {
        guard let u = read(Glance.self, glance)?.usual.joined().first(where: { $0.id == key }) else { return nil }
        let tap = Tap(id: UUID().uuidString.lowercased(), usual: u, date: Dates.today(now), time: Dates.clock(now), at: Int(now.timeIntervalSince1970 * 1000))
        write(tap, to: inbox.appending(path: "add-\(tap.id)")); write(tap, to: last)
        return tap
    }
    static func takeBack(_ id: String) {
        let waiting = inbox.appending(path: "add-\(id)")
        if FileManager.default.fileExists(atPath: waiting.path) { try? FileManager.default.removeItem(at: waiting) } else { write(id, to: inbox.appending(path: "undo-\(id)")) }
        try? FileManager.default.removeItem(at: last)
    }
    /// The app has taken these in.
    static func clear(taps: [Tap], undone: [String]) { for name in taps.map({ "add-\($0.id)" }) + undone.map({ "undo-\($0)" }) { try? FileManager.default.removeItem(at: inbox.appending(path: name)) } }
    /// Forgets every tap. The app writes its own part anew.
    static func empty() { for old in [inbox, last] { try? FileManager.default.removeItem(at: old) } }
    /// The newest tap, for as long as Undo is offered.
    static let undoTime = 90.0
    static func justAdded(_ now: Date) -> Tap? { read(Tap.self, last).flatMap { let age = now.timeIntervalSince1970 - Double($0.at) / 1000; return age >= -5 && age < undoTime ? $0 : nil } }
}
