import Foundation
import Observation
import UIKit

/// Cloud Backup's schedule. It runs when Kharchly is opened or left, if it's time and something has changed.
@MainActor @Observable
final class CloudKeeper {
    private(set) var busy = false
    /// What went wrong the last time it tried.
    private(set) var trouble: CloudServer.Trouble?
    @ObservationIgnored private let store: Store
    @ObservationIgnored private let server: CloudServer
    @ObservationIgnored private var tried = Date.distantPast
    @ObservationIgnored private var checking = false
    @ObservationIgnored private var known: (code: String, keys: Vault.Keys)?
    init(_ store: Store, server: CloudServer = CloudServer()) { self.store = store; self.server = server }

    private func keys(_ code: String) -> Vault.Keys { if let known, known.code == code { return known.keys }; let k = Vault.keys(code); known = (code, k); return k }
    private static func why(_ e: Error) -> CloudServer.Trouble { e as? CloudServer.Trouble ?? .server }

    /// Worked out away from the screen, so opening the app stays smooth.
    private func unchanged(since print: String?) async -> Bool {
        guard let print else { return false }
        let data = store.data
        return await Task.detached { Backup.fingerprint(data) == print }.value
    }
    /// One job at a time. Gives nothing when it worked.
    @discardableResult private func job(_ work: () async throws -> Void) async -> CloudServer.Trouble? {
        busy = true
        // A little more time from the iPhone, so leaving the app doesn't cut a backup short.
        let more = UIApplication.shared.beginBackgroundTask()
        var problem: CloudServer.Trouble?
        do { try await work() } catch { problem = Self.why(error) }
        busy = false; trouble = problem
        UIApplication.shared.endBackgroundTask(more)
        return problem
    }
    private func send() async throws {
        guard let cloud = store.data.settings.cloud else { return }
        let data = store.data
        let (file, print) = try await Task.detached { (try Backup.forCloud(data, every: cloud.every), Backup.fingerprint(data)) }.value
        let at = try await server.upload(keys(cloud.code), file)
        // The schedule may have changed meanwhile.
        store.commit { d in if var still = d.settings.cloud, still.code == cloud.code { still.last = at; still.print = print; d.settings.cloud = still } }
    }

    func auto() async {
        guard store.status == .ready, let cloud = store.data.settings.cloud, !busy, cloud.isDue(store.today), trouble == nil || abs(tried.timeIntervalSinceNow) > 600 else { return }
        if checking { return }
        checking = true
        let same = await unchanged(since: cloud.print)
        checking = false
        if busy || (same && !cloud.isOld(store.today)) { return }
        tried = Date()
        await job { try await send() }
    }
    enum Outcome: Equatable { case done, same, failed(CloudServer.Trouble) }
    /// Backs up because the person asked. `same` means the newest backup already holds everything.
    func now() async -> Outcome {
        guard let cloud = store.data.settings.cloud, !busy else { return .same }
        var same = false
        let problem = await job {
            if await unchanged(since: cloud.print) {
                do { same = try await server.list(keys(cloud.code)).contains { $0.at == cloud.last } } catch CloudServer.Trouble.missing {}
            }
            if !same { try await send() }
        }
        return problem.map(Outcome.failed) ?? (same ? .same : .done)
    }
    func start(_ code: String, every: Int) async -> CloudServer.Trouble? {
        store.commit { $0.settings.cloud = CloudPlan(code: code, every: every, since: Store.stamp()) }
        return await job { try await send() }
    }
    func stop() { store.commit { $0.settings.cloud = nil; $0.settings.needsCode = false }; trouble = nil }
    /// Deletes every copy on the server, then turns Cloud Backup off. Leaves it on when the server can't be reached.
    func erase() async -> CloudServer.Trouble? {
        await job { if let cloud = store.data.settings.cloud { try await server.removeAll(keys(cloud.code)); store.commit { $0.settings.cloud = nil } } }
    }

    func list(_ code: String) async throws -> [CloudServer.Stored] {
        let found = try await server.list(keys(code))
        if found.isEmpty { throw CloudServer.Trouble.missing }
        return found
    }
    /// Fetches one backup, checks all of it, and only then puts it on this phone. With a typed-in code, Cloud Backup also carries on from here with that code.
    func restore(_ code: String, _ at: Int, newest: Int, typed: Bool) async throws {
        let file: Data
        do { file = try await server.download(keys(code), at) } catch let e as CloudServer.Trouble { throw e } catch { throw Backup.Problem(text: "This backup can't be opened. Try an older one.") }
        let data = try Backup.read(file)
        store.restore(data, saying: typed ? "Welcome back. Cloud Backup is on here too." : "Backup restored", cloud: typed ? CloudPlan(code: code, every: Backup.every(file) ?? 7, since: Store.stamp(), last: newest) : nil)
    }

    static func words(_ e: Error) -> String {
        switch e {
        case CloudServer.Trouble.offline: "The backup server can't be reached. Check your internet connection."
        case CloudServer.Trouble.busy: "The backup server is busy. Wait a few minutes, then try again."
        case CloudServer.Trouble.full: "The backup server has no space for new people right now. Export a backup file instead."
        case CloudServer.Trouble.big: "You have more data than Cloud Backup can hold. Export a backup file instead."
        case CloudServer.Trouble.missing: "The backup server doesn't recognise this recovery code."
        case let p as Backup.Problem: p.text
        default: "The backup server had a problem. Try again later."
        }
    }
}
