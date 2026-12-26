import Foundation
import UserNotifications

/// Hands the reminders to the iPhone, which shows them even when the app is closed, and answers when one is tapped.
@MainActor
final class Notifier: NSObject {
    static let shared = Notifier()
    private var store: Store?, router: Router?
    private var given: [Reminder]?
    private var work: Task<Void, Never>?
    private let center = UNUserNotificationCenter.current()
    private static let bill = "bill", paid = "paid"

    func start(_ store: Store, _ router: Router) {
        self.store = store; self.router = router
        center.delegate = self
        let action = UNNotificationAction(identifier: Self.paid, title: "Mark as Paid", options: [.authenticationRequired], icon: UNNotificationActionIcon(systemImageName: "checkmark.circle"))
        center.setNotificationCategories([UNNotificationCategory(identifier: Self.bill, actions: [action], intentIdentifiers: [])])
        store.changed.append { [weak self] in self?.update() }
    }
    /// Turns reminders on, if the iPhone allows it.
    func turnOn() async -> Bool {
        guard let store else { return false }
        let yes = await ask()
        if yes { store.commit { $0.settings.reminders.on = true; $0.settings.reminders.asked = true }; update(again: true) }
        return yes
    }
    /// Asks the first time. False when the person said no, now or earlier: only the iPhone's Settings can change that.
    func ask() async -> Bool { (try? await center.requestAuthorization(options: [.alert, .sound])) ?? false }
    func allowed() async -> Bool { [.authorized, .provisional, .ephemeral].contains(await center.notificationSettings().authorizationStatus) }

    /// Replaces everything waiting with the current plan. One at a time, so an older plan never lands on a newer one.
    func update(again: Bool = false) {
        guard let store, store.status == .ready else { return }
        let plan = Reminder.plan(store.data, today: store.today, now: Dates.clock())
        guard again || plan != given else { return }
        given = plan
        let before = work, rules = store.data.recurring
        work = Task { [center] in
            await before?.value
            center.removeAllPendingNotificationRequests()
            for r in Self.soon == nil ? plan : Array(plan.prefix(1)) { try? await center.add(Self.request(r, soon: Self.soon)) }
            // One still on the Lock Screen goes once its bill is paid or deleted.
            let old = await center.deliveredNotifications().map(\.request).filter { r in
                guard let id = r.content.userInfo["rule"] as? String, !id.isEmpty, let due = r.content.userInfo["due"] as? String else { return false }
                return rules.first { $0.id == id }.map { Bills.nextOpen($0) > due } ?? true
            }
            center.removeDeliveredNotifications(withIdentifiers: old.map(\.identifier))
        }
    }
    static func request(_ r: Reminder, soon: Double? = nil) -> UNNotificationRequest {
        let content = UNMutableNotificationContent()
        content.title = r.title; content.body = r.body; content.sound = .default; content.threadIdentifier = "bills"
        content.userInfo = ["due": r.due, "rule": r.ruleId ?? ""]
        if r.ruleId != nil { content.categoryIdentifier = bill }
        return UNNotificationRequest(identifier: r.id, content: content, trigger: soon.map { UNTimeIntervalNotificationTrigger(timeInterval: $0, repeats: false) } ?? trigger(r))
    }
    static func trigger(_ r: Reminder) -> UNNotificationTrigger {
        let p = Dates.parts(r.day), t = r.time.split(separator: ":").map { Int($0) ?? 0 }
        return UNCalendarNotificationTrigger(dateMatching: DateComponents(calendar: Calendar(identifier: .gregorian), year: p.y, month: p.m, day: p.d, hour: t[0], minute: t[1]), repeats: false)
    }
    /// Only for tests: shows the first one after this many seconds.
    private static var soon: Double? {
        #if DEBUG
        let n = UserDefaults.standard.double(forKey: "soon"); return n > 0 ? n : nil
        #else
        return nil
        #endif
    }

    /// May run with the app in the background, so the change has to be on the phone's storage before this ends.
    fileprivate func answer(_ action: String, rule id: String, due: ISODate) async {
        guard let store else { return }
        store.open()
        if action == Self.paid {
            // Only if that date is still the one to pay: a second tap, or an older reminder, changes nothing.
            if let rule = store.data.recurring.first(where: { $0.id == id }), !rule.paused, Bills.nextOpen(rule) == due { store.markPaid(rule); await store.settle(); await work?.value }
        } else if action == UNNotificationDefaultActionIdentifier { router?.panel = nil; router?.tab = .bills }
    }
}
extension Notifier: UNUserNotificationCenterDelegate {
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) {
        let info = response.notification.request.content.userInfo, action = response.actionIdentifier
        let rule = info["rule"] as? String ?? "", due = info["due"] as? String ?? ""
        Task { @MainActor in await self.answer(action, rule: rule, due: due); done() }
    }
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) { done([.banner, .list, .sound]) }
}
