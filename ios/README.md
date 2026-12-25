# Kharchly for iPhone

The native app, in SwiftUI. It's an early version: Home, Quick Add, History, Bills with reminders, Money with accounts and credit cards, and backups shared with the web app. It needs iOS 26 or later.

**Run it:** open `Kharchly.xcodeproj` in Xcode, choose your team under Signing & Capabilities, choose your iPhone at the top, and press ⌘R.

- `Kharchly/Core`: money, dates, budgets, balances, cards, bills, reminders, friends, suggestions, backups and storage. No screens.
- `Kharchly/Notifier.swift`: hands the reminders to the iPhone.
- `Kharchly/Views`: the screens.
- `KharchlyUITests`: uses the app the way a person would.
- `Shared.xcconfig`: the version. Your signing team goes in `Team.xcconfig`, which is never uploaded.
- `KharchlyTests`: tests. `parity.json` holds the web app's own answers, and the iPhone app has to give the same ones. After changing a rule in the web app, run `npx tsx ios/tools/parity.ts` in the main folder.
- To run only some tests while fixing something, end the commit message with a line such as `Only: KharchlyTests`.
- `tools/demo.json`: made-up data for tests and pictures.
