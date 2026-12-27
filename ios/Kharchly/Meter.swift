#if DEBUG
import notify
import QuartzCore
import SwiftUI

/// Only for the speed test: how long the screen's own thread is busy at a time. Anything longer than a frame shows as a stutter.
@MainActor enum Meter {
    private static var began = 0.0, spent: UInt64 = 0, total = 0.0, longest = 0.0, half = 0, full = 0, passes = 0, token: Int32 = 0
    static func start(_ path: String) {
        // First and last in line, so everything the system does in between counts too.
        let wake = CFRunLoopObserverCreateWithHandler(nil, CFRunLoopActivity.afterWaiting.rawValue, true, .min) { _, _ in MainActor.assumeIsolated { began = CACurrentMediaTime() } }
        let rest = CFRunLoopObserverCreateWithHandler(nil, CFRunLoopActivity.beforeWaiting.rawValue, true, .max) { _, _ in
            MainActor.assumeIsolated {
                guard began > 0 else { return }
                let ms = (CACurrentMediaTime() - began) * 1000; began = 0
                total += ms; longest = max(longest, ms); passes += 1
                if ms > 8.3 { half += 1 }; if ms > 16.7 { full += 1 }
            }
        }
        CFRunLoopAddObserver(CFRunLoopGetMain(), wake, .commonModes); CFRunLoopAddObserver(CFRunLoopGetMain(), rest, .commonModes)
        notify_register_dispatch("kharchly.meter", &token, .main) { _ in
            MainActor.assumeIsolated {
                // The time the thread really worked, which a slow or shared Mac doesn't change much.
                let now = clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID), work = Double(now - spent) / 1e6; spent = now
                try? String(format: "work %.0f ms, busy %.0f ms, longest %.1f ms, over 8 ms: %d, over 16 ms: %d, of %d", work, total, longest, half, full, passes).write(toFile: path, atomically: true, encoding: .utf8)
                total = 0; longest = 0; half = 0; full = 0; passes = 0
            }
        }
    }
}
#endif
