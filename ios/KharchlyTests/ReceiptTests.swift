import ImageIO
import UIKit
import UniformTypeIdentifiers
import XCTest
@testable import Kharchly

/// Receipts: reading them, keeping them, and keeping them on this iPhone.
@MainActor
final class ReceiptTests: XCTestCase {
    private var root: URL!
    override func setUp() async throws { root = URL.temporaryDirectory.appending(path: UUID().uuidString) }
    override func tearDown() async throws { try? FileManager.default.removeItem(at: root) }

    /// Lines from the top down, each as tall as given.
    private func page(_ rows: [(String, Double)]) -> [Reader.Line] { var y = 0.02; return rows.map { t, h in defer { y += h + 0.012 }; return Reader.Line(text: t, x: 0.2, y: y, width: 0.6, height: h) } }

    func testPaymentScreenshots() {
        let today = "2026-12-27"
        // Laid out the way payment apps do it, with made-up people.
        let a = Reader.read(page([("2:09", 0.016), ("To Sharma Stores", 0.02), ("+91 98000 00000", 0.014), ("₹1,250.50", 0.06), ("Completed", 0.016), ("27 Dec 2026, 2:05 pm", 0.014), ("Example Bank 1234", 0.014), ("UPI transaction ID", 0.012), ("636012345678", 0.012), ("To: SHARMA STORES", 0.012)]), today: today)
        XCTAssertEqual(a, Reader.Found(amount: 125050, name: "Sharma Stores", date: "2026-12-27", time: "14:05"))
        let b = Reader.read(page([("14:10", 0.016), ("Transaction Successful", 0.02), ("02:05 pm on 26 Dec 2026", 0.013), ("Paid to", 0.013), ("Riya Books ₹120", 0.018), ("riya@example", 0.012), ("Transaction ID", 0.012), ("T2612261405", 0.012), ("Debited from", 0.012), ("XXXXXX1234 ₹120", 0.014), ("UTR: 636012345678", 0.012)]), today: today)
        XCTAssertEqual(b, Reader.Found(amount: 12000, name: "Riya Books", date: "2026-12-26", time: "14:05"))
        let c = Reader.read(page([("Payment Successful", 0.022), ("₹499", 0.055), ("Rupees Four Hundred Ninety Nine Only", 0.013), ("To: METRO CARD RECHARGE", 0.016), ("UPI ID: metro@example", 0.012), ("5 Jan 2026, 09:30 AM", 0.012), ("You won ₹20 cashback", 0.03)]), today: today)
        XCTAssertEqual(c, Reader.Found(amount: 49900, name: "Metro Card Recharge", date: "2026-01-05", time: "09:30"))
        XCTAssertEqual(Reader.read(page([("Payment failed", 0.03), ("₹499", 0.055), ("To Sharma Stores", 0.02), ("UPI", 0.01)]), today: today).trouble, .failed)
        XCTAssertEqual(Reader.read(page([("₹499", 0.055), ("Received from Aman", 0.02), ("UPI transaction ID", 0.01)]), today: today).trouble, .received)
        XCTAssertNil(Reader.read(page([("₹499", 0.055), ("Paid to Aman", 0.02), ("UPI", 0.01)]), today: today).trouble)
    }
    func testShopReceipts() {
        let today = "2026-12-27", r = { (t: String, x: Double, y: Double) in Reader.Line(text: t, x: x, y: y, width: 0.2, height: 0.02) }
        // Names on the left and amounts on the right come as separate lines.
        let bill = [r("CORNER KITCHEN PVT LTD", 0.3, 0.05), r("14 Lake Road", 0.35, 0.08), r("GSTIN: 00MADEUP", 0.3, 0.1), r("Bill No: 1187", 0.1, 0.15), r("24/12/2026", 0.7, 0.151), r("20:41", 0.75, 0.18), r("2 Masala dosa", 0.1, 0.25), r("160.00", 0.7, 0.25), r("Total Qty: 7", 0.1, 0.4), r("Subtotal", 0.1, 0.45), r("430.00", 0.7, 0.451), r("CGST 2.5%", 0.1, 0.5), r("10.75", 0.7, 0.5), r("GRAND TOTAL", 0.1, 0.6), r("451.00", 0.7, 0.603), r("Paid by UPI", 0.4, 0.7), r("Savings 40.00", 0.4, 0.75)]
        XCTAssertEqual(Reader.read(bill, today: today), Reader.Found(amount: 45100, name: "Corner Kitchen", date: "2026-12-24", time: "20:41"))
        XCTAssertEqual(Reader.read(page([("Hotel Lakeview", 0.03), ("Tax Invoice", 0.02), ("Total Rs. 1,02,350", 0.02)]), today: today), Reader.Found(amount: 10235000, name: "Hotel Lakeview"))
        XCTAssertEqual(Reader.read(page([("Total 25%", 0.02), ("12/12", 0.02), ("hello", 0.02)]), today: today).amount, nil)
        XCTAssertEqual(Reader.read([], today: today), Reader.Found())
        for (text, day) in [("Dec 3, 2026", "2026-12-03"), ("3rd December 2026", "2026-12-03"), ("03-12-26", "2026-12-03"), ("2026-12-03", "2026-12-03"), ("03.12.2026", "2026-12-03"), ("28 Dec 2026", nil), ("31/02/2026", nil), ("1 Jan 2019", nil), ("5 market street", nil), ("30 Dec, 5:00 pm", "2025-12-30")] as [(String, String?)] { XCTAssertEqual(Reader.read(page([(text, 0.02)]), today: today).date, day, text) }
    }
    /// What the iPhone's own reader makes of real pictures. The rupee sign is the hard part.
    func testReadingRealPictures() throws {
        let paper = try Picture.image(Data(contentsOf: URL(filePath: #filePath).deletingLastPathComponent().deletingLastPathComponent().appending(path: "tools/receipt.jpg")))
        let found = Reader.read(paper, today: "2026-12-27"); print("SEEN paper: \(found) from \(Reader.lines(paper).map(\.text))")
        XCTAssertEqual(found, Reader.Found(amount: 45100, name: "Corner Kitchen", date: "2026-12-24", time: "20:41"))
        var wrong = 0, missed = 0, all = 0
        for dark in [false, true] {
            for (n, text) in ["₹5", "₹15", "₹40", "₹99", "₹120", "₹250", "₹500", "₹750", "₹999", "₹1,250", "₹2,000", "₹12,499", "₹1,02,350", "₹45.50", "₹1,250.75"].enumerated() {
                let size = CGSize(width: 1206, height: 2622), big: CGFloat = n % 2 == 0 ? 170 : 120, font = [UIFont.systemFont(ofSize: big), .systemFont(ofSize: big, weight: .semibold), UIFont(name: "HelveticaNeue", size: big)!, UIFont(name: "AvenirNext-Medium", size: big)!, .systemFont(ofSize: big, weight: .bold)][(n + (dark ? 2 : 0)) % 5]
                let format = UIGraphicsImageRendererFormat(); format.scale = 1
                let shot = UIGraphicsImageRenderer(size: size, format: format).image { c in
                    (dark ? UIColor(white: 0.07, alpha: 1) : .white).setFill(); c.fill(CGRect(origin: .zero, size: size))
                    func put(_ s: String, _ y: CGFloat, _ f: UIFont) { let a: [NSAttributedString.Key: Any] = [.font: f, .foregroundColor: dark ? UIColor.white : UIColor.black], w = (s as NSString).size(withAttributes: a).width; (s as NSString).draw(at: CGPoint(x: (size.width - w) / 2, y: y), withAttributes: a) }
                    put("2:09", 40, .systemFont(ofSize: 48)); put("To Sharma Stores", 420, .systemFont(ofSize: 60)); put(text, 640, font); put("Completed", 1000, .systemFont(ofSize: 44)); put("27 Dec 2026, 2:05 pm", 1090, .systemFont(ofSize: 44)); put("UPI transaction ID", 1500, .systemFont(ofSize: 40)); put("636012345678", 1560, .systemFont(ofSize: 40)); if n % 4 == 1 { put("Debited \(text)", 1700, .systemFont(ofSize: 40)) }
                }.cgImage!
                let f = Reader.read(shot, today: "2026-12-27"), want = Money.paise(Money.clean(text)); all += 1
                if f.amount == nil { missed += 1 } else if f.amount != want { wrong += 1 }
                if f.amount != want || f.name != "Sharma Stores" || f.time != "14:05" { print("SEEN shot \(text): \(f) from \(Reader.lines(shot).map(\.text))") }
            }
        }
        print("SEEN shots: \(all) read, \(wrong) wrong, \(missed) without an amount")
        XCTAssertEqual(wrong, 0, "a wrong amount is worse than none")
    }

    private func picture(_ w: Int = 40, _ h: Int = 60) -> CGImage { let f = UIGraphicsImageRendererFormat(); f.scale = 1; return UIGraphicsImageRenderer(size: CGSize(width: w, height: h), format: f).image { c in UIColor.orange.setFill(); c.fill(CGRect(x: 0, y: 0, width: w, height: h)) }.cgImage! }
    func testPicturesFollowTheirExpense() async throws {
        let s = Store(file: root.appending(path: "kharchly.json"), day: "2026-12-25"); s.open()
        func expense(_ note: String) -> Entry { Entry(id: Store.newId(), amount: 100, categoryId: "food", note: note, mode: .upi, date: "2026-12-25", createdAt: Store.stamp(), time: "10:00") }
        let e = expense("a"), one = try Picture.keep(picture()), two = try Picture.keep(picture())
        s.save(e, replacing: nil, pictures: [one, two])
        let kept = s.receipts.of(e.id); XCTAssertEqual(kept.count, 2); XCTAssertFalse(FileManager.default.fileExists(atPath: one.path)); XCTAssertTrue(kept.allSatisfy { FileManager.default.fileExists(atPath: $0.path) })
        // One is taken off and another added.
        let three = try Picture.keep(picture()); s.save(e, replacing: e, pictures: [kept[1], three]); XCTAssertEqual(s.receipts.of(e.id).first, kept[1]); XCTAssertEqual(s.receipts.of(e.id).count, 2); XCTAssertFalse(FileManager.default.fileExists(atPath: kept[0].path))
        // Changing the expense without looking at them leaves them alone.
        s.save(e, replacing: e); XCTAssertEqual(s.receipts.count, 2)
        // Deleted with it, back with Undo, and gone for good the next time.
        s.delete(e); XCTAssertEqual(s.receipts.count, 0); s.notice?.undo?(); XCTAssertEqual(s.receipts.of(e.id).count, 2)
        let again = Receipts(s.receipts.folder); await again.open(); XCTAssertEqual(again.of(e.id).map(\.lastPathComponent), s.receipts.of(e.id).map(\.lastPathComponent))
        s.delete(e); let after = Receipts(s.receipts.folder); await after.open(); XCTAssertEqual(after.count, 0); XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: s.receipts.folder.path), [])
        // The automatic expense of a bill hands them to the payment that replaces it.
        let auto = Entry(id: "bill:b:2026-12-20", amount: 100, categoryId: "food", note: "Wi-Fi", mode: .upi, date: "2026-12-20", createdAt: 1, time: nil, recurringId: "b")
        s.save(auto, replacing: nil, pictures: [try Picture.keep(picture())]); s.receipts.hand(from: auto.id, to: "new"); XCTAssertEqual(s.receipts.of("new").count, 1); XCTAssertEqual(s.receipts.of(auto.id).count, 0)
        XCTAssertEqual(s.receipts.strays(s.data.entries), ["new"]); s.receipts.remove(keys: ["new"]); XCTAssertEqual(s.receipts.count, 0)
        s.save(e, replacing: nil, pictures: [try Picture.keep(picture())]); s.eraseAll(); XCTAssertEqual(s.receipts.count, 0); XCTAssertFalse(FileManager.default.fileExists(atPath: s.receipts.folder.path))
    }
    func testPicturesNeverLeaveTheIPhone() async throws {
        let s = Store(file: root.appending(path: "kharchly.json"), day: "2026-12-25"); s.open()
        let e = Entry(id: "e1", amount: 100, categoryId: "food", note: "a", mode: .upi, date: "2026-12-25", createdAt: 1, time: "10:00"), before = Backup.fingerprint(s.data)
        s.save(e, replacing: nil); let plain = Backup.fingerprint(s.data); XCTAssertNotEqual(plain, before)
        s.save(e, replacing: e, pictures: [try Picture.keep(picture())])
        XCTAssertEqual(Backup.fingerprint(s.data), plain, "a backup doesn't even know there is one")
        let name = s.receipts.of("e1")[0].lastPathComponent
        for file in [try Backup.make(s.data), try Backup.forCloud(s.data, every: 7), Excel.workbook(s.data, "2026-12", made: DateComponents())] { XCTAssertNil(file.range(of: Data(name.utf8))); XCTAssertNil(file.range(of: Data("receipt".utf8))) }
        XCTAssertEqual(try s.receipts.folder.resourceValues(forKeys: [.isExcludedFromBackupKey]).isExcludedFromBackup, true, "left out of iCloud Backup")
        // An id made to climb out of the folder, or to hide as someone else's.
        for id in ["../../kharchly", "a/b", "a_b", "", "..", "A", String(repeating: "a", count: 300), "é"] { let k = Receipts.key(id); XCTAssertFalse(k.contains { "/._".contains($0) } || k.isEmpty || k == id, id) }
        XCTAssertEqual(Set(["../a", "../b", "a_b", "a/b"].map(Receipts.key)).count, 4)
        s.receipts.set([try Picture.keep(picture())], for: "../../evil"); XCTAssertEqual(s.receipts.of("../../evil")[0].deletingLastPathComponent().path, s.receipts.folder.path)
    }
    func testPicturesAreMadeSmallAndLoseWhereTheyWereTaken() throws {
        // A big photo with a place and a time in it.
        let out = NSMutableData(), to = CGImageDestinationCreateWithData(out, UTType.jpeg.identifier as CFString, 1, nil)!
        CGImageDestinationAddImage(to, picture(4000, 3000), [kCGImagePropertyGPSDictionary: [kCGImagePropertyGPSLatitude: 12.5, kCGImagePropertyGPSLatitudeRef: "N"], kCGImagePropertyExifDictionary: [kCGImagePropertyExifDateTimeOriginal: "2026:12:24 10:00:00"], kCGImagePropertyOrientation: 6] as CFDictionary); CGImageDestinationFinalize(to)
        let small = try Picture.image(out as Data); XCTAssertEqual([small.width, small.height], [1800, 2400], "turned the right way up")
        let file = try Picture.keep(small), about = CGImageSourceCopyPropertiesAtIndex(CGImageSourceCreateWithURL(file as CFURL, nil)!, 0, nil) as? [CFString: Any]
        XCTAssertNil(about?[kCGImagePropertyGPSDictionary]); XCTAssertNil((about?[kCGImagePropertyExifDictionary] as? [CFString: Any])?[kCGImagePropertyExifDateTimeOriginal])
        print("SEEN picture: \(file.pathExtension), \(Receipts.size([file])) bytes")
        for bad in [Data(), Data("hello".utf8), Data("%PDF-1.4 nothing".utf8), (out as Data).prefix(300)] { XCTAssertThrowsError(try Picture.images(Data(bad))) }
        // A PNG that says it is far bigger than the iPhone's memory.
        var png = picture(8, 8).png; png.replaceSubrange(16..<24, with: [0, 0, 0x75, 0x30, 0, 0, 0x75, 0x30]); XCTAssertThrowsError(try Picture.image(png))
        let pdf = UIGraphicsPDFRenderer(bounds: CGRect(x: 0, y: 0, width: 300, height: 500)).pdfData { c in for _ in 0..<5 { c.beginPage(); ("Total 450.00" as NSString).draw(at: CGPoint(x: 40, y: 80), withAttributes: [.font: UIFont.systemFont(ofSize: 24)]) } }
        let pages = try Picture.images(pdf); XCTAssertEqual(pages.count, 3); XCTAssertEqual(Reader.read(pages[0], today: "2026-12-27").amount, 45000)
    }
}
private extension CGImage { var png: Data { UIImage(cgImage: self).pngData()! } }
