#if DEBUG
import notify
import QuartzCore
import SwiftUI

/// Only for the speed test: how long the screen's own thread is busy at a time, and with what. Anything longer than a frame shows as a stutter.
@MainActor enum Meter {
    private static var began = 0.0, spent: UInt64 = 0, total = 0.0, longest = 0.0, half = 0, full = 0, passes = 0, token: Int32 = 0
    static func start(_ path: String) {
        // First and last in line, so everything the system does in between counts too.
        let wake = CFRunLoopObserverCreateWithHandler(nil, CFRunLoopActivity.afterWaiting.rawValue, true, .min) { _, _ in MainActor.assumeIsolated { began = CACurrentMediaTime(); Probe.busy = true } }
        let rest = CFRunLoopObserverCreateWithHandler(nil, CFRunLoopActivity.beforeWaiting.rawValue, true, .max) { _, _ in
            MainActor.assumeIsolated {
                Probe.busy = false
                guard began > 0 else { return }
                let ms = (CACurrentMediaTime() - began) * 1000; began = 0
                total += ms; longest = max(longest, ms); passes += 1
                if ms > 8.3 { half += 1 }; if ms > 16.7 { full += 1 }
            }
        }
        CFRunLoopAddObserver(CFRunLoopGetMain(), wake, .commonModes); CFRunLoopAddObserver(CFRunLoopGetMain(), rest, .commonModes)
        Probe.start()
        notify_register_dispatch("kharchly.meter", &token, .main) { _ in
            MainActor.assumeIsolated {
                // The time the thread really worked, which a slow or shared Mac doesn't change much.
                let now = clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID), work = Double(now - spent) / 1e6
                let line = String(format: "work %.0f ms, busy %.0f ms, longest %.1f ms, over 8 ms: %d, over 16 ms: %d, of %d", work, total, longest, half, full, passes)
                try? (line + "\n" + Probe.heavy()).write(toFile: path, atomically: true, encoding: .utf8)
                total = 0; longest = 0; half = 0; full = 0; passes = 0; spent = clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID)
            }
        }
    }
}

/// Looks every few milliseconds at what the main thread is in the middle of, while it is busy.
private enum Probe {
    static let most = 12_000, deep = 384
    nonisolated(unsafe) static var busy = false
    nonisolated(unsafe) static var count = 0
    nonisolated(unsafe) static let frames = UnsafeMutablePointer<UnsafeMutableRawPointer?>.allocate(capacity: most * deep)
    nonisolated(unsafe) static let depths = UnsafeMutablePointer<Int32>.allocate(capacity: most)
    static func start() {
        frames[0] = nil; depths[0] = 0
        var warm = [UnsafeMutableRawPointer?](repeating: nil, count: 4); _ = backtrace(&warm, 4)
        signal(SIGUSR2) { _ in
            let n = Probe.count
            guard n < Probe.most else { return }
            Probe.depths[n] = backtrace(Probe.frames + n * Probe.deep, Int32(Probe.deep)); Probe.count = n + 1
        }
        let main = pthread_self()
        Thread.detachNewThread { while true { usleep(5000); if busy { pthread_kill(main, SIGUSR2) } } }
    }
    /// How many of the looks found each function running, with everything it had called counted in.
    static func heavy() -> String {
        let all = count; count = most // no more looks while these are added up
        defer { count = 0 }
        var names: [UnsafeMutableRawPointer: String] = [:], mine: [String: Int] = [:], theirs: [String: Int] = [:], ends: [String: Int] = [:]
        for n in 0..<all {
            var seen = Set<String>()
            for i in 2..<max(2, Int(depths[n])) {
                guard let at = frames[n * deep + i] else { continue }
                let name = names[at] ?? {
                    var info = Dl_info(); dladdr(at, &info)
                    let lib = info.dli_fname.map { String(cString: $0).split(separator: "/").last.map(String.init) ?? "?" } ?? "?", text = "\(info.dli_sname.map { String(cString: $0) } ?? "?") \(lib)"
                    names[at] = text; return text
                }()
                if i == 3 { ends[name, default: 0] += 1 }
                if seen.insert(name).inserted { if name.hasSuffix(" Kharchly") || name.hasSuffix("Kharchly.debug.dylib") { mine[name, default: 0] += 1 } else { theirs[name, default: 0] += 1 } }
            }
        }
        func top(_ title: String, _ list: [String: Int], _ k: Int) -> String { list.filter { $0.value * 10 < all * 9 && !$0.key.contains("redacted") }.sorted { $0.value > $1.value }.prefix(k).map { "\(title) \($0.value) \($0.key)" }.joined(separator: "\n") }
        return "looks \(all)\n" + [top("mine", mine, 16), top("system", theirs, 45), top("end", ends, 10)].joined(separator: "\n")
    }
}
#endif
