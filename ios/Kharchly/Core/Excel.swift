import CoreTransferable
import Foundation
import UniformTypeIdentifiers

/// A summary, every expense, and every rupee that came in or moved, for one month or year. The same workbook as the web app's, byte for byte.
enum Excel {
    /// How a cell looks. The numbers are places in the style list below.
    enum Style: Int { case plain, title, head, headRight, date, time, money, total, share, soft, bold, count }
    enum Value: Equatable { case none, text(String), number(Double) }
    /// Text, a number, or a formula together with its answer, so every app shows it at once.
    struct Cell { var value: Value, style = Style.plain, formula: String? = nil }
    struct Sheet { var name: String, widths: [Int], rows: [[Cell?]], frozen = 0, filter: String? = nil, upright = false }

    /// "2026-12" for a month, or "2026" for a year.
    static func label(_ span: String) -> String { span.count == 4 ? span : Dates.monthLabel(span) }
    static func count(_ entries: [Entry], in span: String) -> Int { entries.reduce(0) { $1.date.hasPrefix(span) ? $0 + 1 : $0 } }

    private static func text(_ t: String, _ s: Style = .plain) -> Cell { Cell(value: .text(t), style: s) }
    private static func money(_ p: Paise, _ f: String? = nil, _ s: Style = .money) -> Cell { Cell(value: .number(Double(p) / 100), style: s, formula: f) }
    /// Excel counts days from the end of 1899, and time as part of a day.
    private static func day(_ d: ISODate) -> Cell { Cell(value: .number(Double(Dates.number(d) + 25569)), style: .date) }
    private static func clock(_ t: String?) -> Cell? { t.map { Cell(value: .number(Double((Int($0.prefix(2)) ?? 0) * 60 + (Int($0.suffix(2)) ?? 0)) / 1440), style: .time) } }
    private static func heads(_ left: [String], _ right: [String] = [], _ more: [String] = []) -> [Cell?] {
        var out: [Cell?] = []
        for t in left { out.append(text(t, .head)) }
        for t in right { out.append(text(t, .headRight)) }
        for t in more { out.append(text(t, .head)) }
        return out
    }

    static func workbook(_ d: AppData, _ span: String, made: DateComponents) -> Data {
        let accounts = Dictionary(d.accounts.map { ($0.id, $0.name) }, uniquingKeysWith: { a, _ in a }), people = Dictionary(d.people.map { ($0.id, $0.name) }, uniquingKeysWith: { a, _ in a }), categories = Dictionary(d.categories.map { ($0.id, $0.name) }, uniquingKeysWith: { a, _ in a })
        func account(_ id: String?) -> String { id == Balance.cash ? "Cash" : id.flatMap { accounts[$0] } ?? "" }
        func friend(_ id: String?) -> String { id.flatMap { people[$0] } ?? "A friend" }
        func category(_ id: String) -> String { categories[id] ?? "Uncategorised" }
        func paidWith(_ e: Entry) -> String { e.paidBy.map { "Paid by \(friend($0))" } ?? e.mode.label }

        let back = Friends.paidBack(d.entries, d.flows)
        let list = Array(d.entries.filter { $0.date.hasPrefix(span) }.newestFirst.reversed())
        let cost = Friends.costs(d.entries, back).filter { $0.date.hasPrefix(span) } // after what friends have paid back
        let spent = cost.total, last = list.count + 1 // the row of the last expense
        var grid: [[Cell?]] = [heads(["Date", "Time", "Note", "Category", "Paid With", "Account"], ["Amount", "Paid Back", "Cost to You"], ["Shared With"])]
        for (i, e) in list.enumerated() {
            let got = back[e.id] ?? 0, place = e.paidBy != nil ? "" : account(e.mode == .cash ? Balance.cash : e.accountId)
            var row: [Cell?] = [day(e.date), clock(e.time), text(e.note), text(category(e.categoryId)), text(paidWith(e)), text(place)]
            row.append(money(e.amount)); row.append(got > 0 ? money(got) : nil); row.append(money(e.amount - got, "G\(i + 2)-H\(i + 2)")); row.append(text(e.shares.map { friend($0.personId) }.joined(separator: ", ")))
            grid.append(row)
        }
        let expenses = Sheet(name: "Expenses", widths: [14, 8, 30, 18, 20, 20, 15, 15, 15, 28], rows: grid, frozen: 1, filter: list.isEmpty ? nil : "A1:J\(last)")

        func col(_ c: String) -> String { "Expenses!$\(c)$2:$\(c)$\(max(2, last))" }
        var rows: [[Cell?]] = [[text("Kharchly, \(label(span))", .title)], [text("\(list.count) \(list.count == 1 ? "expense" : "expenses"). Amounts are after what friends have paid back.", .soft)], []]
        /// One table with a total under it. `match` is the column of the Expenses sheet that names each row.
        func table(_ title: String, _ match: String, _ lines: [(name: String, amount: Paise)]) {
            rows.append(heads([title], ["Spent", "Share"]))
            let first = rows.count + 1, end = rows.count + lines.count
            for l in lines {
                let r = rows.count + 1
                rows.append([text(l.name), money(l.amount, "SUMPRODUCT((\(col(match))=A\(r))*\(col("I")))"), Cell(value: .number(spent != 0 ? Double(l.amount) / Double(spent) : 0), style: .share, formula: "IF(B$\(end + 1)=0,0,B\(r)/B$\(end + 1))")])
            }
            rows.append([text("Total", .bold), money(spent, "SUM(B\(first):B\(end))", .total), Cell(value: .none, style: .total)]); rows.append([])
        }
        if !list.isEmpty {
            // Two categories that share a name are one line, because that is how the formulas read them.
            var merged: [(key: String, name: String, amount: Paise)] = []
            for r in Insights.byCategory(cost) {
                let name = category(r.categoryId), key = name.lowercased()
                if let i = merged.firstIndex(where: { $0.key == key }) { merged[i].amount += r.amount } else { merged.append((key, name, r.amount)) }
            }
            table("Category", "D", merged.stableSorted { $0.amount > $1.amount }.map { ($0.name, $0.amount) })
            var ways: [(name: String, amount: Paise)] = [], friends: [(name: String, amount: Paise)] = []
            for w in Insights.byMode(cost) { if let mode = w.mode { ways.append((mode.label, w.amount)) } }
            for e in cost where e.paidBy != nil { let name = paidWith(e); if let i = friends.firstIndex(where: { $0.name == name }) { friends[i].amount += e.amount } else { friends.append((name, e.amount)) } }
            ways += friends
            table("Paid With", "E", ways)
        }
        if span.count == 4 {
            if let one = list.first, let end = list.last {
                let months = (0..<12).map { Dates.shift("\(span)-01", $0) }.filter { $0 >= Dates.month(one.date) && $0 <= Dates.month(end.date) }
                func at(_ m: MonthKey) -> String { let p = Dates.parts(m); return "DATE(\(p.y),\(p.m),1)" }
                rows.append(heads(["Month"], ["Spent", "Budget"]))
                for m in months { rows.append([text(Dates.monthLabel(m)), money(cost.within(m).total, "SUMIFS(\(col("I")),\(col("A")),\">=\"&\(at(m)),\(col("A")),\"<\"&\(at(Dates.shift(m, 1))))"), Budget.amount(d.settings.budgets, in: m).map { money($0) }]) }
                rows.append([text("Total", .bold), money(spent, "SUM(B\(rows.count - months.count + 1):B\(rows.count))", .total), Cell(value: .none, style: .total)])
            }
        } else if let budget = Budget.amount(d.settings.budgets, in: span) {
            rows.append(heads(["Budget"], ["Amount", ""])); rows.append([text("Monthly budget"), money(budget)]); rows.append([text("Spent"), money(spent, list.isEmpty ? nil : "SUM(\(col("I")))")])
            let r = rows.count
            rows.append([text(spent > budget ? "Over by" : "Left", .bold), money(abs(budget - spent), "ABS(B\(r - 1)-B\(r))", .total), Cell(value: .none, style: .total)])
        }

        let flows = d.flows.filter { $0.date.hasPrefix(span) }.stableSorted { a, b in a.date != b.date ? a.date < b.date : a.createdAt < b.createdAt }
        var moved: [[Cell?]] = [heads(["Date", "Time", "What", "From", "To"], ["Amount"], ["Note"])]
        for f in flows {
            let what = f.personId != nil ? (f.to == nil ? "Paid back \(friend(f.personId))" : "\(friend(f.personId)) paid back") : f.from == nil ? "Money in" : "Moved"
            let from = f.from != nil ? account(f.from) : f.personId != nil ? friend(f.personId) : "", to = f.to != nil ? account(f.to) : friend(f.personId)
            moved.append([day(f.date), clock(f.time), text(what), text(from), text(to), money(f.amount), text(f.note)])
        }
        var sheets = [Sheet(name: "Summary", widths: [30, 18, 16], rows: rows, upright: true), expenses]
        if !flows.isEmpty { sheets.append(Sheet(name: "Money In and Moves", widths: [14, 8, 26, 22, 22, 15, 30], rows: moved, frozen: 1, filter: "A1:G\(flows.count + 1)")) }
        return file(sheets, made)
    }

    // ---------- the file: a zip of XML files ----------
    private static let head = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n"
    private static let main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", pkg = "http://schemas.openxmlformats.org/package/2006"
    /// Leaves out characters that XML doesn't allow, so an odd note can't make a file that won't open.
    private static func escape(_ s: String) -> String {
        var out = String.UnicodeScalarView()
        for u in s.unicodeScalars {
            switch u.value {
            case 0...8, 11, 12, 14...31, 0xFFFE, 0xFFFF: continue
            case 38: out.append(contentsOf: "&amp;".unicodeScalars)
            case 60: out.append(contentsOf: "&lt;".unicodeScalars)
            case 62: out.append(contentsOf: "&gt;".unicodeScalars)
            case 34: out.append(contentsOf: "&quot;".unicodeScalars)
            default: out.append(u)
            }
        }
        return String(out)
    }
    static func column(_ n: Int) -> String { (n >= 26 ? column(n / 26 - 1) : "") + String(UnicodeScalar(UInt8(65 + n % 26))) }
    /// 450, 45.5 or 0.00002, never 2e-05.
    private static func plain(_ n: Double) -> String { if n == n.rounded(), abs(n) < 1e15 { return String(Int(n)) }; let s = "\(n)"; return s.contains("e") ? Decimal(string: s).map { "\($0)" } ?? s : s }

    private static let rupees = escape("[>=10000000]\"₹\"##\\,##\\,##\\,##0.00;[>=100000]\"₹\"##\\,##\\,##0.00;\"₹\"##,##0.00")
    private static func font(_ size: Int, _ color: String, _ bold: Bool = false) -> String { "<font>\(bold ? "<b/>" : "")<sz val=\"\(size)\"/><color rgb=\"FF\(color)\"/><name val=\"Arial\"/><family val=\"2\"/></font>" }
    private static func xf(_ num: Int, _ font: Int, _ fill: Int = 0, _ border: Int = 0, _ align: String = "") -> String {
        "<xf numFmtId=\"\(num)\" fontId=\"\(font)\" fillId=\"\(fill)\" borderId=\"\(border)\" xfId=\"0\" applyNumberFormat=\"1\" applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\"" + (align.isEmpty ? "/>" : " applyAlignment=\"1\"><alignment \(align)/></xf>")
    }
    private static let styles: String = {
        var s = "\(head)<styleSheet xmlns=\"\(main)\"><numFmts count=\"4\"><numFmt numFmtId=\"164\" formatCode=\"\(rupees)\"/><numFmt numFmtId=\"165\" formatCode=\"d mmm yyyy\"/><numFmt numFmtId=\"166\" formatCode=\"hh:mm\"/><numFmt numFmtId=\"167\" formatCode=\"0.0%\"/></numFmts>"
        s += "<fonts count=\"5\">\(font(11, "141619"))\(font(18, "141619", true))\(font(11, "FFFFFF", true))\(font(11, "141619", true))\(font(10, "5F6772"))</fonts>"
        s += "<fills count=\"4\"><fill><patternFill patternType=\"none\"/></fill><fill><patternFill patternType=\"gray125\"/></fill><fill><patternFill patternType=\"solid\"><fgColor rgb=\"FF4F46E5\"/><bgColor indexed=\"64\"/></patternFill></fill><fill><patternFill patternType=\"solid\"><fgColor rgb=\"FFEEF0FF\"/><bgColor indexed=\"64\"/></patternFill></fill></fills>"
        s += "<borders count=\"2\"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top style=\"thin\"><color rgb=\"FF4F46E5\"/></top><bottom/><diagonal/></border></borders>"
        let list = [xf(0, 0), xf(0, 1), xf(0, 2, 2, 0, "vertical=\"center\""), xf(0, 2, 2, 0, "horizontal=\"right\" vertical=\"center\""), xf(165, 0, 0, 0, "horizontal=\"left\""), xf(166, 0, 0, 0, "horizontal=\"left\""), xf(164, 0), xf(164, 3, 3, 1), xf(167, 0), xf(0, 4), xf(0, 3, 3, 1), xf(1, 0)]
        s += "<cellStyleXfs count=\"1\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\"/></cellStyleXfs><cellXfs count=\"12\">\(list.joined())</cellXfs>"
        return s + "<cellStyles count=\"1\"><cellStyle name=\"Normal\" xfId=\"0\" builtinId=\"0\"/></cellStyles></styleSheet>"
    }()
    private static func xml(_ sheet: Sheet) -> String {
        var s = "\(head)<worksheet xmlns=\"\(main)\"><sheetPr><pageSetUpPr fitToPage=\"1\"/></sheetPr><sheetViews><sheetView showGridLines=\"0\" workbookViewId=\"0\">"
        if sheet.frozen > 0 { s += "<pane ySplit=\"\(sheet.frozen)\" topLeftCell=\"A\(sheet.frozen + 1)\" activePane=\"bottomLeft\" state=\"frozen\"/><selection pane=\"bottomLeft\"/>" }
        s += "</sheetView></sheetViews><sheetFormatPr defaultRowHeight=\"16\"/><cols>"
        for (i, w) in sheet.widths.enumerated() { s += "<col min=\"\(i + 1)\" max=\"\(i + 1)\" width=\"\(w)\" customWidth=\"1\"/>" }
        s += "</cols><sheetData>"
        for (r, cells) in sheet.rows.enumerated() {
            s += "<row r=\"\(r + 1)\">"
            for (i, cell) in cells.enumerated() {
                guard let c = cell else { continue }
                let empty = c.value == .none || c.value == .text("")
                if empty && c.style == .plain { continue }
                s += "<c r=\"\(column(i))\(r + 1)\" s=\"\(c.style.rawValue)\""
                if empty { s += "/>"; continue }
                switch c.value {
                case .number(let n): s += c.formula.map { "><f>\(escape($0))</f><v>\(plain(n))</v></c>" } ?? "><v>\(plain(n))</v></c>"
                case .text(let t): s += " t=\"inlineStr\"><is><t xml:space=\"preserve\">\(escape(t))</t></is></c>"
                case .none: break
                }
            }
            s += "</row>"
        }
        s += "</sheetData>"
        if let f = sheet.filter { s += "<autoFilter ref=\"\(f)\"/>" }
        return s + "<pageMargins left=\"0.5\" right=\"0.5\" top=\"0.6\" bottom=\"0.6\" header=\"0.3\" footer=\"0.3\"/><pageSetup paperSize=\"9\" orientation=\"\(sheet.upright ? "portrait" : "landscape")\" fitToWidth=\"1\" fitToHeight=\"0\"/></worksheet>"
    }
    private static func file(_ sheets: [Sheet], _ made: DateComponents) -> Data {
        let ids = 1...sheets.count
        let names = sheets.enumerated().compactMap { i, s in s.filter.map { f in "<definedName name=\"_xlnm._FilterDatabase\" localSheetId=\"\(i)\" hidden=\"1\">'\(escape(s.name))'!\(f.replacing(#/([A-Z]+)(\d+)/#) { "$\($0.1)$\($0.2)" })</definedName>" } }
        let types = ids.map { "<Override PartName=\"/xl/worksheets/sheet\($0).xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>" }.joined()
        var parts: [(String, String)] = [
            ("[Content_Types].xml", "\(head)<Types xmlns=\"\(pkg)/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/><Override PartName=\"/xl/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml\"/>\(types)</Types>"),
            ("_rels/.rels", "\(head)<Relationships xmlns=\"\(pkg)/relationships\"><Relationship Id=\"rId1\" Type=\"\(rel)/officeDocument\" Target=\"xl/workbook.xml\"/></Relationships>"),
            ("xl/workbook.xml", "\(head)<workbook xmlns=\"\(main)\" xmlns:r=\"\(rel)\"><sheets>\(sheets.enumerated().map { i, s in "<sheet name=\"\(escape(s.name))\" sheetId=\"\(i + 1)\" r:id=\"rId\(i + 1)\"/>" }.joined())</sheets>\(names.isEmpty ? "" : "<definedNames>\(names.joined())</definedNames>")</workbook>"),
            ("xl/_rels/workbook.xml.rels", "\(head)<Relationships xmlns=\"\(pkg)/relationships\">\(ids.map { "<Relationship Id=\"rId\($0)\" Type=\"\(rel)/worksheet\" Target=\"worksheets/sheet\($0).xml\"/>" }.joined())<Relationship Id=\"rId\(sheets.count + 1)\" Type=\"\(rel)/styles\" Target=\"styles.xml\"/></Relationships>"),
            ("xl/styles.xml", styles),
        ]
        for (i, s) in sheets.enumerated() { parts.append(("xl/worksheets/sheet\(i + 1).xml", xml(s))) }
        return zip(parts, made)
    }
    private static func zip(_ files: [(String, String)], _ made: DateComponents) -> Data {
        var out = Data(), index = Data()
        /// Numbers written the way a zip wants them, the smallest part first.
        func put(_ n: Int, _ bytes: Int, in d: inout Data) { for i in 0..<bytes { d.append(UInt8(n >> (8 * i) & 0xFF)) } }
        let hour = made.hour ?? 0, minute = made.minute ?? 0, second = made.second ?? 0, year = made.year ?? 1980, month = made.month ?? 1, day = made.day ?? 1
        let time = (hour << 11) | (minute << 5) | (second >> 1), date = ((year - 1980) << 9) | (month << 5) | day
        for (name, body) in files {
            let n = Data(name.utf8), data = Data(body.utf8), sum = Int(Gzip.crc(data))
            func common(_ d: inout Data) { for (v, size) in [(20, 2), (0, 2), (0, 2), (time, 2), (date, 2), (sum, 4), (data.count, 4), (data.count, 4), (n.count, 2)] { put(v, size, in: &d) } }
            put(0x0201_4B50, 4, in: &index); put(20, 2, in: &index); common(&index); index.append(Data(count: 12)); put(out.count, 4, in: &index); index.append(n)
            put(0x0403_4B50, 4, in: &out); common(&out); put(0, 2, in: &out); out.append(n); out.append(data)
        }
        let at = out.count, size = index.count
        out.append(index)
        for (v, bytes) in [(0x0605_4B50, 4), (0, 2), (0, 2), (files.count, 2), (files.count, 2), (size, 4), (at, 4), (0, 2)] { put(v, bytes, in: &out) }
        return out
    }
}

/// The spreadsheet for the share sheet. Made only once the person has chosen where it goes.
struct Workbook: Transferable {
    var data: AppData, span: String
    static let type = UTType("org.openxmlformats.spreadsheetml.sheet") ?? .data
    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(exportedContentType: type) { w in SentTransferredFile(try w.write()) }.suggestedFileName { "Kharchly \($0.span).xlsx" }
    }
    /// Made files, which hold everything in plain text, so they are cleared the next time the app opens.
    static let folder = URL.temporaryDirectory.appending(path: "Shared")
    func write() throws -> URL {
        try FileManager.default.createDirectory(at: Self.folder, withIntermediateDirectories: true)
        let url = Self.folder.appending(path: "Kharchly \(span).xlsx")
        try Excel.workbook(data, span, made: Calendar(identifier: .gregorian).dateComponents([.year, .month, .day, .hour, .minute, .second], from: Date())).write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        return url
    }
}
