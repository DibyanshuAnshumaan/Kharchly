import LocalAuthentication
import SwiftUI

/// Covers the whole app, sheets included, until the right face or PIN. Also hides it in the app switcher.
@MainActor @Observable
final class Gate {
    private(set) var locked = false
    @ObservationIgnored private let store: Store
    @ObservationIgnored private var window: UIWindow?
    @ObservationIgnored private var left: Date?
    /// True while the iPhone's own Face ID question is up. It makes the app look like it was left.
    @ObservationIgnored private var asking = false
    /// The face is asked for once by itself. After that it takes a tap, so Cancel doesn't bring it straight back.
    @ObservationIgnored private var asked = false
    init(_ store: Store) { self.store = store }

    /// Locked from the first moment the app is opened.
    func opened() { if store.data.settings.lock != nil { lock(); if scene?.activationState == .foregroundActive { ask() } } }
    func changed(to phase: ScenePhase) {
        guard let choice = store.data.settings.lock else { hide(); return }
        switch phase {
        case .active:
            if let left, !locked, Date().timeIntervalSince(left) >= Double(choice.after) || left > Date() { lock() }
            left = nil
            if locked { ask() } else { hide() }
        case .inactive: if !asking { cover() }
        case .background: cover(); asked = false; if left == nil { left = Date() }
        @unknown default: break
        }
    }
    private var scene: UIWindowScene? { UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first }
    private func lock() { locked = true; asked = false; cover(); reading(false) }
    func unlock() { Pin.note(right: true); locked = false; hide() }
    private func ask() {
        guard !asked, let choice = store.data.settings.lock, choice.face else { return }
        asked = true
        Task { if await check(orPasscode: choice.pin == nil), locked { unlock() } }
    }
    private func cover() {
        guard window == nil, let scene else { return }
        let made = UIWindow(windowScene: scene)
        made.rootViewController = UIHostingController(rootView: LockView().environment(store).environment(self).modifier(Dressed(text: store.data.settings.text)))
        made.windowLevel = .alert + 1
        made.overrideUserInterfaceStyle = store.data.settings.theme == "dark" ? .dark : store.data.settings.theme == "light" ? .light : .unspecified
        made.isHidden = false
        window = made
    }
    private func hide() { window?.isHidden = true; window = nil; reading(true) }
    /// Keeps the keyboard and VoiceOver out of what is behind a locked cover.
    private func reading(_ on: Bool) {
        for w in scene?.windows ?? [] where w !== window { if !on { w.endEditing(true) }; w.accessibilityElementsHidden = !on }
    }

    /// Face ID, or Touch ID on phones with a button. Nothing when this iPhone has neither set up.
    static var name: String? {
        let c = LAContext()
        guard c.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil) else { return nil }
        switch c.biometryType {
        case .faceID: return "Face ID"
        case .touchID: return "Touch ID"
        default: return nil
        }
    }
    /// With no PIN of its own, the app falls back on the iPhone's passcode, so nobody is shut out when Face ID fails.
    func check(orPasscode: Bool, why: String = "Open Kharchly") async -> Bool {
        guard !asking else { return false }
        asking = true
        defer { asking = false }
        let c = LAContext(), policy: LAPolicy = orPasscode ? .deviceOwnerAuthentication : .deviceOwnerAuthenticationWithBiometrics
        if !orPasscode { c.localizedFallbackTitle = "" }
        var problem: NSError?
        // Turning the passcode off takes the passcode, so whoever did that could have opened the app anyway.
        if orPasscode, !c.canEvaluatePolicy(policy, error: &problem), problem?.code == LAError.passcodeNotSet.rawValue { return true }
        return (try? await c.evaluatePolicy(policy, localizedReason: why)) ?? false
    }
}
