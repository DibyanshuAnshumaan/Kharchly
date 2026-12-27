import SwiftUI

/// Notices when the iPhone holds itself back, so the app can ask less of it.
@MainActor enum Power {
    static func watch() {
        check()
        for name in [Notification.Name.NSProcessInfoPowerStateDidChange, ProcessInfo.thermalStateDidChangeNotification] {
            NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { _ in MainActor.assumeIsolated { check() } }
        }
    }
    static func check() {
        let p = ProcessInfo.processInfo, now = p.isLowPowerModeEnabled || p.thermalState == .serious || p.thermalState == .critical
        if Tone.shared.strained != now { Tone.shared.strained = now }
    }
}

/// What costs the most while a page scrolls is the blur along its edges, worked out again for every frame. With light effects
/// the page passes behind a plain colour at the top in its place. That lies over the page, so switching never sends it back to its start.
private struct Edges: ViewModifier {
    func body(content: Content) -> some View {
        let light = Tone.shared.light
        content.scrollEdgeEffectHidden(light, for: .all)
            .overlay(alignment: .top) { if light { Look.page.ignoresSafeArea(edges: .top).frame(height: 0).allowsHitTesting(false).accessibilityHidden(true) } }
    }
}
extension ToolbarContent {
    /// Buttons at the top of a page. Their glass is drawn again for every frame of a scroll, so with light effects they go without.
    func lighter() -> some ToolbarContent { sharedBackgroundVisibility(Tone.shared.light ? .hidden : .automatic) }
}
extension View {
    /// For everything that scrolls.
    func edges() -> some View { modifier(Edges()) }
}
