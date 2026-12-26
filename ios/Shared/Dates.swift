import Foundation

/// Dates are plain calendar text, "YYYY-MM-DD", with no clock time or time zone, so an expense can never slip into the day before.
typealias ISODate = String
/// "YYYY-MM"
typealias MonthKey = String

enum Dates {
    static let months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
    private static let weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

    static func make(_ y: Int, _ m: Int, _ d: Int) -> ISODate { "\(pad(y, 4))-\(pad(m, 2))-\(pad(d, 2))" }
    static func parts(_ date: String) -> (y: Int, m: Int, d: Int) {
        // Read letter by letter, because every screen does this for every expense.
        var y = 0, m = 1, d = 1, n = 0, at = 0
        func put() { if at == 0 { y = n } else if at == 1 { m = n } else if at == 2 { d = n } }
        for c in date.utf8 { if c == 45 { put(); at += 1; n = 0 } else if c >= 48, c <= 57 { n = n * 10 + Int(c) - 48 } }
        put()
        return (y, m, d)
    }
    static func daysIn(_ y: Int, _ m: Int) -> Int {
        switch m {
        case 2: return (y % 4 == 0 && y % 100 != 0) || y % 400 == 0 ? 29 : 28
        case 4, 6, 9, 11: return 30
        default: return 31
        }
    }
    static func isDate(_ text: String) -> Bool {
        let c = Array(text.utf8)
        guard c.count == 10, c[4] == 45, c[7] == 45 else { return false }
        for (i, x) in c.enumerated() where i != 4 && i != 7 { guard x >= 48 && x <= 57 else { return false } }
        let (y, m, d) = parts(text)
        return y >= 1970 && (1...12).contains(m) && d >= 1 && d <= daysIn(y, m)
    }
    static func isTime(_ text: String) -> Bool {
        let c = Array(text.utf8)
        guard c.count == 5, c[2] == 58 else { return false }
        for (i, x) in c.enumerated() where i != 2 { guard x >= 48 && x <= 57 else { return false } }
        return Int(text.prefix(2))! < 24 && Int(text.suffix(2))! < 60
    }

    // ----- counting -----
    /// Days since 1 January 1970.
    static func number(_ date: ISODate) -> Int {
        let (y0, m, d) = parts(date)
        let y = m <= 2 ? y0 - 1 : y0
        let era = (y >= 0 ? y : y - 399) / 400
        let yoe = y - era * 400
        let doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1
        return era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719_468
    }
    static func date(_ number: Int) -> ISODate {
        let z = number + 719_468
        let era = (z >= 0 ? z : z - 146_096) / 146_097
        let doe = z - era * 146_097
        let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365
        let doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
        let mp = (5 * doy + 2) / 153
        let m = mp < 10 ? mp + 3 : mp - 9
        return make(yoe + era * 400 + (m <= 2 ? 1 : 0), m, doy - (153 * mp + 2) / 5 + 1)
    }
    static func add(_ date: ISODate, days: Int) -> ISODate { self.date(number(date) + days) }
    static func gap(_ from: ISODate, _ to: ISODate) -> Int { number(to) - number(from) }
    /// Always counted from the first date, so 31 Jan gives 28 Feb and then 31 Mar.
    static func add(_ date: ISODate, months n: Int) -> ISODate {
        let (y, m, d) = parts(date)
        let index = y * 12 + (m - 1) + n
        let ny = Int((Double(index) / 12).rounded(.down)), nm = index - ny * 12 + 1
        return make(ny, nm, min(d, daysIn(ny, nm)))
    }

    // ----- months -----
    static func month(_ date: ISODate) -> MonthKey { String(date.prefix(7)) }
    static func shift(_ month: MonthKey, _ n: Int) -> MonthKey { self.month(add("\(month)-01", months: n)) }
    static func length(_ month: MonthKey) -> Int { let p = parts(month); return daysIn(p.y, p.m) }
    static func endOfMonth(_ date: ISODate) -> ISODate { let p = parts(date); return make(p.y, p.m, daysIn(p.y, p.m)) }
    /// Counts today, so the last day of the month gives 1.
    static func daysLeft(_ today: ISODate) -> Int { gap(today, endOfMonth(today)) + 1 }

    // ----- now -----
    private static let calendar: Calendar = { var c = Calendar(identifier: .gregorian); c.timeZone = .autoupdatingCurrent; return c }()
    static func today(_ now: Date = Date()) -> ISODate { let c = calendar.dateComponents([.year, .month, .day], from: now); return make(c.year!, c.month!, c.day!) }
    static func clock(_ now: Date = Date()) -> String { let c = calendar.dateComponents([.hour, .minute], from: now); return "\(pad(c.hour!, 2)):\(pad(c.minute!, 2))" }
    /// The moment a date and time stand for on this phone, for the system's date picker.
    static func moment(_ date: ISODate, _ time: String?) -> Date {
        let p = parts(date), t = (time.flatMap { isTime($0) ? $0 : nil } ?? "12:00").split(separator: ":").map { Int($0) ?? 0 }
        return calendar.date(from: DateComponents(year: p.y, month: p.m, day: p.d, hour: t[0], minute: t[1])) ?? Date()
    }

    // ----- words -----
    static func monthName(_ month: MonthKey) -> String { months[max(0, min(11, parts(month).m - 1))] }
    static func monthLabel(_ month: MonthKey) -> String { "\(monthName(month)) \(month.prefix(4))" }
    static func short(_ date: ISODate, today: ISODate? = nil) -> String {
        let (y, m, d) = parts(date), base = "\(d) \(months[m - 1].prefix(3))"
        return today.map { parts($0).y == y } == true ? base : "\(base) \(y)"
    }
    /// Without the year, unless the day is far enough away for that to be unclear.
    static func near(_ date: ISODate, _ today: ISODate) -> String { abs(gap(today, date)) < 300 ? short(date, today: date) : short(date, today: today) }
    /// That day in a month. The 31st is the last day of a shorter one.
    static func dayIn(_ month: MonthKey, _ day: Int) -> ISODate { let p = parts(month); return make(p.y, p.m, min(day, daysIn(p.y, p.m))) }
    static func ordinal(_ n: Int) -> String { "\(n)" + ((11...13).contains(n % 100) ? "th" : [1: "st", 2: "nd", 3: "rd"][n % 10] ?? "th") }
    /// 0 is Sunday.
    static func weekday(_ date: ISODate) -> Int { ((number(date) + 4) % 7 + 7) % 7 }
    static func day(_ date: ISODate, today: ISODate) -> String {
        switch gap(date, today) {
        case 0: return "Today"
        case 1: return "Yesterday"
        default: return "\(weekdays[weekday(date)]) \(short(date, today: today))"
        }
    }

    private static func pad(_ n: Int, _ width: Int) -> String { let s = String(n); return String(repeating: "0", count: max(0, width - s.count)) + s }
}
