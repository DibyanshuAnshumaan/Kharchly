<img src="docs/icon-192.png" alt="Kharchly app icon" width="96">

# Kharchly

A private expense tracker for iPhone that works offline and feels like a native app. No login, no server and no ads: everything you enter stays on your own phone.

**Try it live:** https://dibyanshuanshumaan.github.io/Kharchly/

![Kharchly screens: Home, logging a bill's payment, Money, an account and dark mode](screenshots/preview.png)

*The data in the screenshots is made up.*

## What it does

- **Quick Add:** a large number pad that fills in the date and time, and remembers your last payment mode and bank account
- **Safe to spend:** how much you can spend each day for the rest of the month, after holding back bills that are still due
- **Recurring expenses:** rent, subscriptions and 28-day or 84-day recharges are added on their due dates, including any missed while the app was closed. Pay one early, skip it once, or let it wait until you pay
- **Linked payments:** an expense that matches a recurring one is linked to it, so the bill moves on and is never counted twice
- **Balances:** what each bank account and your wallet hold, with money received and moves between them
- **Category limits:** a monthly limit for any category, with a warning at 80% and when it's passed
- **Monthly summary:** total spent, budget left and spending by category
- **History:** search every expense, tap to edit, swipe to delete, with undo
- **Savings goals:** a target, a progress bar, and money added or withdrawn
- **Backup:** export and import everything as one JSON file
- **iPhone details:** a Liquid Glass look with a bottom bar you can slide along, light and dark mode, Text Size support, and Indian number format (₹1,23,456)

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
| No internet connection | A service worker keeps a full copy of the app on the phone |

**Built with:** React, TypeScript, Tailwind CSS, IndexedDB, esbuild

## Install it on an iPhone

Open https://dibyanshuanshumaan.github.io/Kharchly/ in Safari, tap **Share**, then **Add to Home Screen**.

## Run it yourself

Needs [Node.js](https://nodejs.org) 22 or later.

```
npm install
npm test
npm run build
npm run serve
```

Then open http://localhost:4173.

| Folder | What's inside |
|---|---|
| `src/lib` | Money, dates, budget, limits, balances, recurring expenses, backup and storage |
| `src/screens`, `src/ui` | The screens and the shared iOS-style parts |
| `tests` | Tests for the money, date, budget, limit, balance, recurring and backup logic |
| `scripts` | Build tools and the app icon |
| `docs` | The finished app, which GitHub Pages publishes |

## Versions

Every release is listed in [CHANGELOG.md](CHANGELOG.md). The app shows its own version at the bottom of Settings. In 1.2.3, the last number goes up for a fix, the middle one for a new feature, and the first for a major change.

## Credits

The idea, features and rules are mine. The code was written with Claude, Anthropic's AI assistant. Colours are from Color Hunt ([light](https://colorhunt.co/palette/6f5849a78b71e5bf89f6ebce), [dark](https://colorhunt.co/palette/222831393e46948979dfd0b8)). Icons are from [Ionicons](https://ionic.io/ionicons) (MIT licence).
