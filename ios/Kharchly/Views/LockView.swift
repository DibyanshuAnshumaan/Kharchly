import SwiftUI

/// What the cover shows: the PIN and Face ID while the app is locked, and only the name while it is being left.
struct LockView: View {
    @Environment(Store.self) private var store
    @Environment(Gate.self) private var gate
    @State private var erasing = false
    var body: some View {
        ZStack {
            Look.page.ignoresSafeArea()
            if gate.locked, let choice = store.data.settings.lock {
                LockPad(choice: choice, forgot: { erasing = true }) { gate.unlock() }
            } else { Mark() }
        }
        .alert("Erase Kharchly?", isPresented: $erasing) {
            Button("Erase", role: .destructive) { store.eraseAll(); gate.unlock() }
            Button("Cancel", role: .cancel) {}
        } message: { Text("There's no way to recover a PIN. This deletes every expense, account, goal and setting on this iPhone. Then you can restore a backup, if you saved a recovery code or an exported file.") }
    }
}
private struct Mark: View {
    @ScaledMetric(relativeTo: .largeTitle) private var size = 44
    var body: some View { Image(systemName: "wallet.bifold").font(.system(size: size)).foregroundStyle(Look.accent).accessibilityHidden(true) }
}

/// Asks for the right face or PIN. Also guards a page inside the app.
struct LockPad: View {
    @Environment(Gate.self) private var gate
    var choice: LockChoice
    /// Asks for the face by itself as it appears.
    var auto = false
    var forgot: (() -> Void)?
    var opened: () -> Void
    @State private var tries = Pin.tries
    @State private var now = Date()

    var body: some View {
        let wait = max(0, Int(tries.until.timeIntervalSince(now).rounded(.up))), left = 5 - tries.wrong
        VStack(spacing: 0) {
            Spacer(minLength: 0)
            Mark().padding(.bottom, 14)
            Text("Kharchly is locked").font(.title2.bold())
            Text(wait > 0 ? "Try again in \(wait >= 60 ? "\((wait + 59) / 60) min" : "\(wait) s")" : tries.wrong > 0 ? "Wrong PIN\(left > 0 && left < 3 ? ". \(left) \(left == 1 ? "try" : "tries") left before a wait" : "")" : choice.pin != nil ? "Enter your PIN" : "Use \(Gate.name ?? "your passcode") to open it")
                .font(.subheadline).foregroundStyle(tries.wrong > 0 && choice.pin != nil ? Look.danger : Look.second).padding(.top, 4)
            Spacer(minLength: 0)
            if let pin = choice.pin {
                PinPad(face: choice.face ? face : nil) { typed in
                    let right = await Task.detached { Pin.matches(typed, pin) }.value
                    Pin.note(right: right); tries = Pin.tries; now = Date()
                    if right { opened() }
                    return right
                }
                .disabled(wait > 0)
                if let forgot { TextButton(title: "Forgot PIN?", action: forgot).font(.subheadline).padding(.top, 10) }
            } else { MainButton(title: "Unlock", action: face).padding(.horizontal, 24).padding(.bottom, 24) }
        }
        .frame(maxWidth: 380).padding(.horizontal, 24).padding(.bottom, 12).frame(maxWidth: .infinity, maxHeight: .infinity)
        .task { if auto && choice.face { face() } }
        .task(id: tries) { while tries.until > Date() { try? await Task.sleep(for: .milliseconds(400)); if Task.isCancelled { return }; now = Date() } }
    }
    private func face() { Task { if await gate.check(orPasscode: choice.pin == nil) { opened() } } }
}

/// Four dots and a number pad. `done` answers whether the PIN was right.
struct PinPad: View {
    @Environment(\.isEnabled) private var enabled
    var face: (() -> Void)?
    var done: (String) async -> Bool
    @State private var pin = ""
    @State private var busy = false
    @State private var wrong = 0
    @State private var taps = 0
    var body: some View {
        VStack(spacing: 20) {
            HStack(spacing: 20) { ForEach(0..<Pin.length, id: \.self) { i in Circle().strokeBorder(.primary, lineWidth: 1.8).background(Circle().fill(i < pin.count ? AnyShapeStyle(.primary) : AnyShapeStyle(.clear))).frame(width: 15, height: 15) } }
                .accessibilityElement(children: .ignore).accessibilityLabel("\(pin.count) of \(Pin.length) digits")
                .keyframeAnimator(initialValue: CGFloat(0), trigger: wrong) { dots, x in dots.offset(x: x) } keyframes: { _ in CubicKeyframe(-11, duration: 0.07); CubicKeyframe(11, duration: 0.09); CubicKeyframe(-6, duration: 0.09); CubicKeyframe(0, duration: 0.09) }
            Grid(horizontalSpacing: 10, verticalSpacing: 6) {
                ForEach([1, 4, 7], id: \.self) { n in GridRow { digit(n); digit(n + 1); digit(n + 2) } }
                GridRow {
                    if let face { key(action: face) { Image(systemName: Gate.name == "Touch ID" ? "touchid" : "faceid").foregroundStyle(Look.accent) }.accessibilityLabel("Unlock with \(Gate.name ?? "Face ID")") } else { Color.clear.frame(height: 66) }
                    digit(0)
                    key { if !busy { pin = String(pin.dropLast()) } } label: { Image(systemName: "delete.left").font(.title2) }.accessibilityLabel("Delete digit")
                }
            }
            .opacity(enabled ? 1 : 0.4)
        }
        .sensoryFeedback(.impact(weight: .light), trigger: taps).sensoryFeedback(.error, trigger: wrong)
    }
    private func digit(_ n: Int) -> some View { key { press(n) } label: { Text(String(n)) } }
    private func key(action: @escaping () -> Void, @ViewBuilder label: () -> some View) -> some View { Button(action: action) { label().font(.title).frame(maxWidth: .infinity, minHeight: 66).contentShape(.rect) }.buttonStyle(.plain) }
    private func press(_ n: Int) {
        guard !busy, pin.count < Pin.length else { return }
        pin += String(n); taps += 1
        guard pin.count == Pin.length else { return }
        busy = true
        Task { let right = await done(pin); pin = ""; busy = false; if !right { wrong += 1 } }
    }
}

// ---------- settings ----------
struct LockSettings: View {
    @Environment(Store.self) private var store
    @Environment(Gate.self) private var gate
    /// Someone holding an open phone can't switch the lock off.
    @State private var passed = false
    @State private var setting = false
    private static let after = [(0, "Immediately"), (60, "After 1 minute"), (300, "After 5 minutes"), (900, "After 15 minutes")]
    var body: some View {
        let lock = store.data.settings.lock
        Group {
            if let lock, !passed { LockPad(choice: lock, auto: true) { passed = true }.background(Look.page) } else { form(lock) }
        }
        .navigationTitle("App Lock").navigationBarTitleDisplayMode(.inline)
        .onAppear { if store.data.settings.lock == nil { passed = true } }
        .sheet(isPresented: $setting) { NewPin { pin in change { $0.pin = pin }; store.notice = .init(text: lock?.pin == nil ? "PIN is on" : "PIN changed") } }
    }
    private func form(_ lock: LockChoice?) -> some View {
        let name = Gate.name
        return Form {
            Group {
                Section {
                    if let name = name ?? (lock?.face == true ? "Face ID" : nil) {
                        Toggle(name, isOn: Binding { lock?.face ?? false } set: { on in
                            if on { Task { if await gate.check(orPasscode: false, why: "Use \(name) to open Kharchly") { change { $0.face = true } } } } else { change { $0.face = false } }
                        })
                    }
                    Toggle("PIN", isOn: Binding { lock?.pin != nil } set: { if $0 { setting = true } else { change { $0.pin = nil } } })
                    if lock?.pin != nil { Button("Change PIN") { setting = true } }
                } footer: {
                    if name == nil { Text("Face ID isn't set up on this iPhone. A PIN works without it.") } else if lock?.face == true && lock?.pin == nil { Text("If \(name!) doesn't work, this iPhone's passcode opens Kharchly.") } else { Text("Use either one, or both.") }
                }
                if let lock {
                    Section { Picker("Lock", selection: Binding { lock.after } set: { v in change { $0.after = v } }) { ForEach(Self.after, id: \.0) { Text($0.1).tag($0.0) } } } footer: { Text("How long Kharchly can be left before it locks. It always locks when it's closed and opened again.") }
                    Section { Toggle("Show amounts outside the app", isOn: store.setting(\.openWidgets)) } footer: { Text("The lock doesn't reach widgets and bill reminders, so they leave out amounts unless you allow them here.") }
                }
                Section { Text("The lock keeps people who pick up your phone out of Kharchly, and hides it in the app switcher. If you forget the PIN, the only way back in is to erase Kharchly and restore a backup. So keep your recovery code or an exported backup outside the app first.").font(.footnote).foregroundStyle(Look.second) }
            }
            .listRowBackground(Look.card)
        }
        .kharchlyPage()
    }
    private func change(_ edit: (inout LockChoice) -> Void) { var l = store.data.settings.lock ?? LockChoice(after: 60); edit(&l); passed = true; store.commit { $0.settings.lock = l } }
}

private struct NewPin: View {
    @Environment(\.dismiss) private var dismiss
    var set: (PinHash) -> Void
    @State private var first: String?
    @State private var missed = false
    var body: some View {
        NavigationStack {
            VStack(spacing: 18) {
                Text(missed ? "Those didn't match. Start again." : first == nil ? "Enter 4 digits" : "Enter the same 4 digits again").foregroundStyle(missed ? AnyShapeStyle(Look.danger) : AnyShapeStyle(Look.second))
                PinPad { pin in
                    guard let first else { self.first = pin; missed = false; return true }
                    guard pin == first else { self.first = nil; missed = true; return false }
                    set(await Task.detached { Pin.make(pin) }.value); dismiss()
                    return true
                }
            }
            .padding(.horizontal, 24).padding(.bottom, 12)
            .navigationTitle("Set a PIN").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel", systemImage: "xmark") { dismiss() }.tint(.primary) } }
        }
        .presentationDetents([.height(500)])
    }
}
