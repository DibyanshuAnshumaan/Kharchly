<img src="docs/icon-192.png" alt="Kharchly app icon" width="96">

# Kharchly

A private expense tracker for iPhone, Android, tablets and computers that works offline and feels like a native app. No login and no ads. Everything you enter stays on your own phone, unless you turn on Cloud Backup, which is encrypted before it leaves.

**Try it live:** https://dibyanshuanshumaan.github.io/Kharchly/

![Kharchly screens: Home, the Bills calendar, Quick Add offering chai, Credit Cards, Insights and Money](screenshots/preview.png)

![Kharchly on a computer, with the tabs at the side and Home in two columns](screenshots/computer.jpg)

*The data in the screenshots is made up.*

## What it does

- **Quick Add that remembers:** type "Ch" and it offers "Chai, ₹20, Food, UPI", ready to save in one tap. With nothing typed, it offers what you usually buy at that time of day
- **Safe to spend:** how much you can spend each day for the rest of the month, after holding back bills that are still due
- **Recurring expenses:** rent, subscriptions and 28-day or 84-day recharges are added on their due dates, including any missed while the app was closed. Pay one early, skip it once, or let it wait until you pay
- **Bills calendar:** every bill on its due date, paid, overdue or upcoming, up to a year ahead, with one tap to mark it paid.
- **Paid or overdue:** every recurring expense shows its status. An expense that names one is asked about, so the bill is marked paid and never counted twice
- **Insights:** a chart by category, graphs by day and by month, and a fair comparison with last month, category by category
- **Friends, both ways:** split what you paid, record what a friend paid for you, settle one net amount per person, and send a friendly reminder
- **Balances:** what each bank account and your wallet hold, with money received and moves between them
- **Credit cards:** what you owe, how much of the limit is used, the next statement, and what to pay by when, on a card with a look you choose
- **Category limits:** a monthly limit for any category, with a warning at 80% and when it's passed
- **Monthly summary:** total spent, budget left and spending by category
- **History:** search every expense, filter by amount, way of paying, account or trip, tap to edit, swipe to delete, with undo
- **Receipts and payment screenshots:** up to ten pictures with any expense, kept only on the phone and never in a backup. On Android, share a payment screenshot straight to the app
- **Trips:** a budget of their own, prices in another currency at a rate you enter, and what is left for each day
- **Unspent budget:** at the start of a month it goes into an Emergency Fund, on to the new month, or nowhere. The fund keeps count, and you move the money
- **Month forecast:** where the month is heading, without counting bills or one large purchase twice
- **Savings goals:** a target, a progress bar, and money added or withdrawn
- **App lock:** Face ID, Touch ID or a fingerprint, a PIN, or both
- **Cloud Backup:** an encrypted copy online, made daily, weekly or every 14 days. No account: a recovery code brings everything back on a new phone
- **Excel export:** any month or year as a spreadsheet, with live totals by category, payment mode and month
- **Backup file:** export and import everything as one JSON file
- **Yours to arrange:** choose what Home shows and in which order, the number at its top, a colour, text size, 12 or 24-hour clock, and light, dark or automatic
- **Quick on any phone:** a Liquid Glass look with a bottom bar you can slide along. On a phone that can't keep up, the app notices and switches to lighter effects by itself
- **Fits every screen:** small phones, large text, phones held sideways, foldables, tablets and computers, with a menu at the side and keyboard shortcuts where there is room
- **Indian number format:** ₹1,23,456

## How it works

| Problem | Solution |
|---|---|
| Decimal rounding errors in money | Every amount is stored as a whole number of paise |
| Dates shifting by a day between time zones | Dates are plain calendar dates, with no clock time attached |
| A bill due on the 31st in a short month | Each date is counted from the first due date: 31 Jan, 28 Feb, 31 Mar |
| Web apps can't run while closed on iPhone | The app catches up on missed bills when it opens |
| The same bill being added twice | Checking and adding happen in one database transaction |
| The iPhone keyboard covering fields in an installed web app | Text fields always sit in the top part of the screen, and amounts use the app's own number pad |
| Sheets sliding in from the wrong place on iPhone | The sheet's container can't be scrolled, so focusing a hidden button no longer moves it |
| A payment logged by hand and the same bill added by the app | The payment is matched by name, category, amount and date, and takes the automatic one's place |
| An old expense logged after a balance was entered | A balance counts only what happened after the moment it was entered |
| A friend paying back months later | The money settles their oldest share first and lowers what that expense cost, while account balances keep the full amount that left the account |
| You and a friend each paying for the other | Both sides are netted into one amount. What one covers for the other settles the oldest share first, and spending always comes to your own share |
| Knowing what a card's bill came to | The app adds up what was owed when the last statement closed, then takes off what has been paid since. If it wasn't keeping count by then, it says so instead of guessing |
| Making an Excel file without a library | An .xlsx is a zip of XML files, so the app writes both itself, with formulas and their answers |
| Locking a web app | A passkey asks for Face ID, or a PIN is checked against a salted PBKDF2 hash, with a growing wait after wrong tries |
| Backing up online without anyone being able to read it | A 130-bit recovery code is made on the phone. HKDF turns it into three separate keys, and each backup is compressed and sealed with AES-256-GCM before it's sent. The server gets the address and a proof of ownership, never the key |
| Backing up when iPhones don't run web apps in the background | The app checks when it opens, counts in calendar days, and sends only if something has changed |
| Glass effects stuttering on cheaper phones | The app compares how evenly pictures arrive during its first movements with how fast the screen runs at rest. After three stutters it turns the blur off, and says so |
| Android's Back button leaving the page behind an open sheet | Newer browsers close the sheet themselves. For older ones, each sheet adds one step to the history for Back to use up |
| Thousands of expenses in one list | Only the first screenful is drawn at once, and more as the end comes near. Search words are prepared once, not on every letter |
| Reading thousands of records at every start | All expenses are also kept as one packed text, column by column, which is read about five times as fast. Every change deletes that copy in the same database transaction, so it can never be out of date, and it's written again in a quiet moment |
| The first tap on + being the slowest | The empty form is put together while nothing else happens. The tap only has to show it |
| Pictures that must never leave the phone | They have a database of their own, which backups and exports don't know about. Each one is drawn anew from its pixels, so a photo's hidden place and time are gone |
| A forecast that a single purchase would throw off | Everyday spending is repeated for the days left. Bills, and purchases ten times the usual size, are counted once |
| Another app sharing a picture to a web app with no server | The service worker catches it on the phone, puts it aside for a moment, and the app takes it from there |
| An older app reading a newer backup | A backup is marked newer only when it holds something the older app would lose |
| No internet connection | A service worker keeps a full copy of the app on the phone |

**Built with:** React, TypeScript, Tailwind CSS, IndexedDB, Web Crypto, esbuild, Cloudflare Workers and D1

## Install it

**iPhone:** open https://dibyanshuanshumaan.github.io/Kharchly/ in Safari, tap **Share**, then **Add to Home Screen**.

**Android:** open the same address in Chrome, tap **⋮**, then **Add to Home screen** or **Install app**. It needs Chrome 111 or later, which runs on Android 7 and up.

**Computer:** open it in Chrome or Edge and click **Install** in the address bar, or in Safari on a Mac choose **File**, then **Add to Dock**. Each device keeps its own expenses. Cloud Backup or a backup file moves them.

## How it's built

These are the commands behind each release. They need [Node.js](https://nodejs.org) 22 or later.

| Command | What it does |
|---|---|
| `npm test` | Runs the logic tests |
| `npm run check` | Checks the types |
| `npm run build` | Writes the finished app to `docs` |
| `npm run serve` | Shows it at http://localhost:4173 |
| `npm run server` | Runs the backup server at http://localhost:8788, for testing |

| Folder | What's inside |
|---|---|
| `src/lib` | Money, dates, budget, limits, balances, credit cards, friends, suggestions, insights, recurring expenses, the lock, Excel, backup, encryption and storage |
| `src/screens`, `src/ui` | The screens and the shared iOS-style parts |
| `tests` | Tests for all of that logic, the encryption, the Excel file and the backup server |
| `server` | The backup server, for Cloudflare Workers with a D1 database |
| `scripts` | Build tools and the app icon |
| `docs` | The finished app, which GitHub Pages publishes |

## Privacy

What is stored, where, and for how long is in [PRIVACY.md](PRIVACY.md).

## Versions

Every release is listed in [CHANGELOG.md](CHANGELOG.md). The app shows its own version at the bottom of Settings. In 1.2.3, the last number goes up for a fix, the middle one for a new feature, and the first for a major change.

## Licence

Copyright © 2026 Dibyanshu Anshumaan. **All rights reserved.** You're welcome to read the code and use the app at the address above. Please don't copy, change, republish or sell it, or use its name or logo, without my written permission. The full terms are in [LICENSE](LICENSE). To ask, [open an issue](https://github.com/DibyanshuAnshumaan/Kharchly/issues).

The open source parts keep their own licences, listed in [docs/licenses.txt](docs/licenses.txt).

## Credits

The idea, features and rules are mine. The code was written with Claude, Anthropic's AI assistant. Icons are from [Ionicons](https://ionic.io/ionicons) (MIT licence).
