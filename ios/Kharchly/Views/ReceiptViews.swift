import PhotosUI
import SwiftUI
import UniformTypeIdentifiers
import VisionKit

/// A picture from a file, small enough for its place.
struct Thumb: View {
    var url: URL
    @State private var image: UIImage?
    var body: some View {
        // The empty colour gives the picture its shape, so a tall one can't push anything aside.
        Color(uiColor: .tertiarySystemFill).overlay { if let image { Image(uiImage: image).resizable().scaledToFill() } }.clipped()
            .task(id: url) { let url = url; image = await Task.detached { (try? Data(contentsOf: url)).flatMap { try? Picture.image($0, longest: 240) }.map { UIImage(cgImage: $0) } }.value }
    }
}

/// Where a picture can come from.
enum PictureSource { case photos, camera, files }
struct PictureMenu: View {
    var full: Bool
    @Binding var source: PictureSource?
    var body: some View {
        Menu("Add a receipt", systemImage: "camera") {
            Section(full ? "This expense has \(Receipts.most) pictures, which is the most." : "Receipt or payment screenshot") {
                Button("Choose Photo or Screenshot", systemImage: "photo.on.rectangle") { hideKeyboard(); source = .photos }
                if VNDocumentCameraViewController.isSupported { Button("Scan with Camera", systemImage: "doc.viewfinder") { hideKeyboard(); source = .camera } }
                Button("Choose File", systemImage: "folder") { hideKeyboard(); source = .files }
            }
            .disabled(full)
        }
    }
}
/// Takes a picture from Photos, the camera or Files, and reads it on the way.
struct PictureTaker: ViewModifier {
    @Environment(Store.self) private var store
    @Binding var source: PictureSource?
    @Binding var busy: Bool
    /// How many more fit.
    var room: Int
    var add: ([URL], Reader.Found) -> Void
    @State private var chosen: [PhotosPickerItem] = []
    @State private var problem: String?
    #if DEBUG
    @MainActor private static var scanned = false
    #endif
    func body(content: Content) -> some View {
        content
            .photosPicker(isPresented: open(.photos), selection: $chosen, maxSelectionCount: max(1, room), matching: .images)
            .onChange(of: chosen) {
                let items = chosen
                if items.isEmpty { return }
                chosen = []
                run {
                    var out: [CGImage] = []
                    for i in items { if let d = try await i.loadTransferable(type: Data.self) { out += try Picture.images(d) } }
                    return out
                }
            }
            .fullScreenCover(isPresented: open(.camera)) { Scanner { pages in source = nil; if !pages.isEmpty { run { pages } } }.ignoresSafeArea() }
            .fileImporter(isPresented: open(.files), allowedContentTypes: [.image, .pdf]) { result in
                guard case .success(let url) = result else { return }
                run {
                    let ours = url.startAccessingSecurityScopedResource()
                    defer { if ours { url.stopAccessingSecurityScopedResource() } }
                    if let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize, size > 80_000_000 { throw Picture.Problem.big }
                    return try Picture.images(Data(contentsOf: url))
                }
            }
            #if DEBUG
            .task { if !Self.scanned, let path = UserDefaults.standard.string(forKey: "scan") { Self.scanned = true; run { try Picture.images(Data(contentsOf: URL(filePath: path))) } } } // for tests: as if this file had been chosen
            #endif
            .alert("Couldn't add that", isPresented: .init(get: { problem != nil }, set: { if !$0 { problem = nil } })) { Button("OK") {} } message: { Text(problem ?? "") }
    }
    private func open(_ s: PictureSource) -> Binding<Bool> { Binding { source == s } set: { on in if on { source = s } else if source == s { source = nil } } }
    /// Everything heavy happens away from the screen.
    private func run(_ load: @escaping @Sendable () async throws -> [CGImage]) {
        busy = true
        let today = store.today, read = store.data.settings.readPictures, room = room
        Task {
            do {
                let (urls, found) = try await Task.detached(priority: .userInitiated) { () -> ([URL], Reader.Found) in
                    var urls: [URL] = [], found = Reader.Found()
                    for image in try await load().prefix(room) {
                        urls.append(try Picture.keep(image))
                        if read, found.amount == nil, found.trouble == nil { let next = Reader.read(image, today: today); if next.amount != nil || next.trouble != nil || found == Reader.Found() { found = next } }
                    }
                    return (urls, found)
                }.value
                if urls.isEmpty { throw Picture.Problem.unreadable }
                add(urls, found)
            } catch { problem = (error as? Picture.Problem ?? .unreadable).localizedDescription }
            busy = false
        }
    }
}

/// Apple's own document camera: it finds the edges of a paper receipt and straightens it.
private struct Scanner: UIViewControllerRepresentable {
    var done: ([CGImage]) -> Void
    func makeCoordinator() -> Coordinator { Coordinator(done) }
    func makeUIViewController(context: Context) -> VNDocumentCameraViewController { let c = VNDocumentCameraViewController(); c.delegate = context.coordinator; return c }
    func updateUIViewController(_ c: VNDocumentCameraViewController, context: Context) {}
    final class Coordinator: NSObject, VNDocumentCameraViewControllerDelegate {
        let done: ([CGImage]) -> Void
        init(_ done: @escaping ([CGImage]) -> Void) { self.done = done }
        func documentCameraViewController(_ c: VNDocumentCameraViewController, didFinishWith scan: VNDocumentCameraScan) {
            done((0..<min(scan.pageCount, Receipts.most)).compactMap { n in autoreleasepool { scan.imageOfPage(at: n).upright(longest: 2400) } })
        }
        func documentCameraViewControllerDidCancel(_ c: VNDocumentCameraViewController) { done([]) }
        func documentCameraViewController(_ c: VNDocumentCameraViewController, didFailWithError error: Error) { done([]) }
    }
}
private extension UIImage {
    func upright(longest: CGFloat) -> CGImage? {
        let scale = min(1, longest / max(size.width, size.height, 1)), to = CGSize(width: size.width * scale, height: size.height * scale), format = UIGraphicsImageRendererFormat(); format.scale = 1; format.opaque = true
        return UIGraphicsImageRenderer(size: to, format: format).image { _ in draw(in: CGRect(origin: .zero, size: to)) }.cgImage
    }
}

/// A picture as big as the screen: pinch or tap twice to look closer, swipe for the next one.
struct PictureViewer: View {
    @Environment(\.dismiss) private var dismiss
    var urls: [URL]
    @State var at: URL?
    var remove: (URL) -> Void
    var body: some View {
        NavigationStack {
            TabView(selection: $at) { ForEach(urls, id: \.self) { ZoomPicture(url: $0).ignoresSafeArea().tag(URL?.some($0)) } }
                .tabViewStyle(.page(indexDisplayMode: urls.count > 1 ? .always : .never)).indexViewStyle(.page(backgroundDisplayMode: .always)).ignoresSafeArea()
                .background(Look.page)
                .navigationTitle(urls.count > 1 ? "\((urls.firstIndex { $0 == at } ?? 0) + 1) of \(urls.count)" : "Receipt").navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark") { dismiss() }.tint(.primary) }
                    if let at {
                        ToolbarItem(placement: .primaryAction) { ShareLink(item: SharedPicture(url: at), preview: SharePreview("Receipt")).tint(.primary) }
                        ToolbarItem(placement: .destructiveAction) { Button("Remove", systemImage: "trash", role: .destructive) { let next = urls.first { $0 != at }; remove(at); if let next { self.at = next } else { dismiss() } } }
                    }
                }
        }
    }
}
private struct ZoomPicture: UIViewRepresentable {
    var url: URL
    final class Zoomer: UIScrollView, UIScrollViewDelegate {
        let picture = UIImageView()
        init() {
            super.init(frame: .zero)
            delegate = self; maximumZoomScale = 6; showsVerticalScrollIndicator = false; showsHorizontalScrollIndicator = false; contentInsetAdjustmentBehavior = .never
            picture.contentMode = .scaleAspectFit; picture.isAccessibilityElement = true; picture.accessibilityLabel = "Picture of the receipt"; addSubview(picture)
            let twice = UITapGestureRecognizer(target: self, action: #selector(closer)); twice.numberOfTapsRequired = 2; addGestureRecognizer(twice)
        }
        required init?(coder: NSCoder) { nil }
        override func layoutSubviews() { super.layoutSubviews(); if zoomScale == 1 { picture.frame = bounds; contentSize = bounds.size } }
        func viewForZooming(in scrollView: UIScrollView) -> UIView? { picture }
        @objc private func closer(_ tap: UITapGestureRecognizer) {
            if zoomScale > 1 { setZoomScale(1, animated: true); return }
            let p = tap.location(in: picture), size = CGSize(width: bounds.width / 2.8, height: bounds.height / 2.8)
            zoom(to: CGRect(x: p.x - size.width / 2, y: p.y - size.height / 2, width: size.width, height: size.height), animated: true)
        }
    }
    func makeUIView(context: Context) -> Zoomer {
        let z = Zoomer(), url = url
        Task { z.picture.image = await Task.detached { (try? Data(contentsOf: url)).flatMap { try? Picture.image($0) }.map { UIImage(cgImage: $0) } }.value }
        return z
    }
    func updateUIView(_ z: Zoomer, context: Context) {}
}
/// What the share sheet gets: an ordinary JPEG that opens everywhere.
private struct SharedPicture: Transferable {
    var url: URL
    static var transferRepresentation: some TransferRepresentation {
        DataRepresentation(exportedContentType: .jpeg) { p in
            guard let d = UIImage(cgImage: try Picture.image(Data(contentsOf: p.url))).jpegData(compressionQuality: 0.85) else { throw Picture.Problem.unreadable }
            return d
        }
        .suggestedFileName("Receipt.jpg")
    }
}

/// Every expense with a picture, and what the pictures take up.
struct ReceiptsView: View {
    @Environment(Store.self) private var store
    @Environment(Router.self) private var router
    @State private var bytes = 0
    var body: some View {
        let receipts = store.receipts, count = receipts.count, strays = receipts.strays(store.data.entries)
        let list = count == 0 ? [] : store.data.entries.filter { !receipts.of($0.id).isEmpty }.newestFirst
        List {
            Group {
                Section {
                    LabeledContent("Pictures", value: count == 0 ? "None" : "\(count), \(ByteCountFormatter.string(fromByteCount: Int64(bytes), countStyle: .file))")
                    Toggle(isOn: store.setting(\.readPictures)) { Text("Fill in from pictures"); Text("Reads the amount, shop and date, on this iPhone") }
                } footer: { Text("Receipts stay on this iPhone. They aren't part of Cloud Backup, exported files or iCloud, so they don't move to a new iPhone. Share any you need to keep elsewhere.") }
                if !strays.isEmpty {
                    Section { AskButton(title: "Delete \(strays.count) Without an Expense", question: "Delete these pictures?", words: "They belong to expenses that aren't in Kharchly any more, for example after importing an older backup.", yes: "Delete") { receipts.remove(keys: strays) } }
                }
                if list.isEmpty { Section { Text("Tap the camera in Quick Add, or in any expense, to add a receipt or a payment screenshot.").foregroundStyle(Look.second) } } else {
                    Section { ForEach(list) { e in Button { router.show(.expense(e)) } label: { HStack(spacing: 12) { if let first = receipts.of(e.id).first { Thumb(url: first).frame(width: 38, height: 46).clipShape(.rect(cornerRadius: 9)) }; EntryRow(entry: e, dated: true, icon: false) } }.buttonStyle(.plain) } } header: { Text("Expenses with receipts").foregroundStyle(Look.second) }
                    Section { AskButton(title: "Delete All Receipts", question: "Delete all receipts?", words: "This deletes every picture from Kharchly. The expenses stay, and so does anything in Photos.", yes: "Delete") { receipts.removeAll() } }
                }
            }
            .listRowBackground(Look.card)
        }
        .kharchlyPage().navigationTitle("Receipts").navigationBarTitleDisplayMode(.inline)
        .task(id: count) { let urls = receipts.files.values.flatMap { $0 }; bytes = await Task.detached { Receipts.size(urls) }.value }
    }
}
