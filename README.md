<img src="docs/icon-192.png" alt="Kharchly app icon" width="96">

# Kharchly

A private expense tracker for iPhone that works offline and feels like a native app. No login and no ads. Everything you enter stays on your own phone, unless you turn on Cloud Backup, which is encrypted before it leaves.

**Try it live:** https://dibyanshuanshumaan.github.io/Kharchly/

![Kharchly screens: Home, a question about a recurring payment, Insights, Money and the lock](screenshots/preview.png)

*The data in the screenshots is made up.*

## What it does

- **Quick Add:** a large number pad that fills in the date and time, and remembers your last payment mode and bank account
- **Safe to spend:** how much you can spend each day for the rest of the month, after holding back bills that are still due
- **Recurring expenses:** rent, subscriptions and 28-day or 84-day recharges are added on their due dates, including any missed while the app was closed. Pay one early, skip it once, or let it wait until you pay
- **Paid or overdue:** every recurring expense shows its status. An expense that names one is asked about, so the bill is marked paid and never counted twice
- **Insights:** a pie chart by category, graphs by day and by month, and a fair comparison with last month
- **Who Owes Me:** split an expense with friends and see what each one still owes
- **Balances:** what each bank account and your wallet hold and what you owe on credit cards, with money received and moves between them
- **Category limits:** a monthly limit for any category, with a warning at 80% and when it's passed
- **Monthly summary:** total spent, budget left and spending by category
- **History:** search every expense, tap to edit, swipe to delete, with undo
- **Savings goals:** a target, a progress bar, and money added or withdrawn
- **App lock:** Face ID or Touch ID, a PIN, or both
- **Cloud Backup:** an encrypted copy online, made daily, weekly or every 14 days. No account: a recovery code brings everything back on a new phone
- **Backup file:** export and import everything as one JSON file
- **iPhone details:** a Liquid Glass look with a bottom bar you can slide along, light, dark or automatic colours, Text Size support, and Indian number format (₹1,23,456)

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
| Locking a web app | A passkey asks for Face ID, or a PIN is checked against a salted PBKDF2 hash, with a growing wait after wrong tries |
| Backing up online without anyone being able to read it | A 130-bit recovery code is made on the phone. HKDF turns it into three separate keys, and each backup is compressed and sealed with AES-256-GCM before it's sent. The server gets the address and a proof of ownership, never the key |
| Backing up when iPhones don't run web apps in the background | The app checks when it opens, counts in calendar days, and sends only if something has changed |
| No internet connection | A service worker keeps a full copy of the app on the phone |

**Built with:** React, TypeScript, Tailwind CSS, IndexedDB, Web Crypto, esbuild, Cloudflare Workers and D1

## Install it on an iPhone

Open https://dibyanshuanshumaan.github.io/Kharchly/ in Safari, tap **Share**, then **Add to Home Screen**.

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
| `src/lib` | Money, dates, budget, limits, balances, friends, insights, recurring expenses, the lock, backup, encryption and storage |
| `src/screens`, `src/ui` | The screens and the shared iOS-style parts |
| `tests` | Tests for the money, date, budget, limit, balance, friend, insight, recurring and backup logic, the encryption and the backup server |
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

The idea, features and rules are mine. The code was written with Claude, Anthropic's AI assistant. Colours are from Color Hunt ([light](https://colorhunt.co/palette/6f5849a78b71e5bf89f6ebce), [dark](https://colorhunt.co/palette/222831393e46948979dfd0b8)). Icons are from [Ionicons](https://ionic.io/ionicons) (MIT licence).
