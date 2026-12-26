import Foundation

/// One notification about a bill, worked out ahead of time.
struct Reminder: Equatable, Identifiable {
    var id: String, day: ISODate, time: String, title: String, body: String, due: ISODate
    /// The recurring expense it is for. Empty for a credit card's bill.
    var ruleId: String?

    /// The iPhone keeps at most 64 waiting for one app.
    static let most = 60
    /// Everything to be reminded of in the next weeks, soonest first: some days ahead if wanted, on the day itself, and once
    /// the day after for a bill the person marks paid themselves. The app works this out again whenever something changes.
    static func plan(_ d: AppData, today: ISODate, now: String) -> [Reminder] {
        let choice = d.settings.reminders
        guard choice.on else { return [] }
        // A reminder shows on the Lock Screen, which App Lock doesn't reach.
        let hidden = d.settings.lock != nil && !d.settings.openWidgets
        var out: [Reminder] = []
        func add(_ key: String, _ name: String, _ amount: Paise?, _ due: ISODate, rule: String?, late: Bool) {
            let days = (choice.before > 0 ? [-choice.before] : []) + [0] + (late ? [1] : [])
            for n in days {
                let day = Dates.add(due, days: n)
                guard day > today || (day == today && choice.time > now) else { continue }
                let what = hidden ? "" : amount.map { "\(Money.inr($0)) " } ?? ""
                let body = switch n {
                case 0: what + (what.isEmpty ? "Due today" : "due today")
                case 1: what + (what.isEmpty ? "Was due yesterday" : "was due yesterday") + ". Mark it paid if you've paid it."
                case -1: what + (what.isEmpty ? "Due tomorrow" : "due tomorrow")
                default: what + (what.isEmpty ? "Due on " : "due on ") + "\(Dates.day(due, today: day)), in \(-n) days"
                }
                out.append(Reminder(id: "\(key):\(due):\(n)", day: day, time: choice.time, title: name, body: body, due: due, ruleId: rule))
            }
        }
        for b in Bills.upcoming(d.recurring, today: today, through: Dates.add(today, days: 62)) { add("bill:\(b.rule.id)", b.rule.name, b.rule.amount, b.date, rule: b.rule.id, late: !b.rule.auto) }
        let month = Dates.month(today)
        for m in 0...2 { for c in Cards.inMonth(Dates.shift(month, m), d, today: today) where c.state != .paid { add("card:\(c.account.id)", "\(c.account.name) bill", c.left, c.date, rule: nil, late: c.left != nil) } }
        var seen = Set<String>()
        return Array(out.filter { seen.insert($0.id).inserted }.stableSorted { $0.day < $1.day }.prefix(most))
    }
}
