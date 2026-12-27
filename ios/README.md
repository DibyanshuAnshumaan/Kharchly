# Kharchly for iPhone

The native app, in SwiftUI, with the same data and rules as the web app: Home, Quick Add, History, Insights, bills with reminders, accounts, credit cards, friends and goals, App Lock, Excel export, Personalise, and Cloud Backup with the same recovery codes. Only here: widgets, bill reminders, themes for credit cards, and receipts and payment screenshots that stay on the iPhone. It needs iOS 26 or later.

**Run it:** open `Kharchly.xcodeproj` in Xcode, choose your team under Signing & Capabilities, choose your iPhone at the top, and press ⌘R. Run installs the fast Release build. The made-up data and the other test switches need Debug, under Edit Scheme, Run.

- `Shared`: money, dates, colours, and what the widgets show. The app and its widgets both use it.
- `KharchlyWidgets`: the widgets. They never read the expenses: `Kharchly/WidgetKeeper.swift` works out a few numbers for them, and takes in what was tapped.
- `Kharchly/Core`: budgets, balances, cards, bills, reminders, friends, insights, suggestions, backups, encryption and storage. No screens.
- `Kharchly/Core/Receipts.swift`: keeps the pictures in a folder of their own, out of every backup. `Kharchly/Core/Reader.swift` reads the amount, shop and date from them, on the iPhone.
- `Kharchly/Core/Excel.swift`: the spreadsheet, the same as the web app's to the last byte.
- `Kharchly/Power.swift`: notices Low Power Mode and heat, and draws less glass, light and movement then. Personalise, Effects sets it by hand.
- `Kharchly/Notifier.swift`: hands the reminders to the iPhone.
- `Kharchly/Gate.swift`: App Lock. `Kharchly/CloudKeeper.swift`: when Cloud Backup runs. The encryption is in `Kharchly/Core/Vault.swift`, and the server in the main folder's `server`.
- `Kharchly/Views`: the screens.
- `KharchlyUITests`: uses the app the way a person would.
- `Shared.xcconfig`: the version. Your signing team goes in `Team.xcconfig`, which is never uploaded.
- `KharchlyTests`: tests. `parity.json` holds the web app's own answers, and the iPhone app has to give the same ones. After changing a rule in the web app, run `npx tsx ios/tools/parity.ts` in the main folder.
- To run only some tests while fixing something, end the commit message with a line such as `Only: KharchlyTests`.
- `KharchlyUITests/SpeedTests.swift` with `Kharchly/Meter.swift` measures how busy the app keeps the screen while it is used. It runs on its own, for a commit message with `Speed:` in it. The numbers are for comparing two versions on the same Mac, not for how an iPhone feels.
- `Kharchly/Views/CardLook.swift`: the themes for credit cards.
- `tools/demo.json` and `tools/receipt.jpg`: made-up data and a made-up receipt, for tests and pictures.
