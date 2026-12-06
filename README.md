# Flow

Flow is a private, offline expense tracker for Android. It follows a simple
"rich dad" idea: every rupee you spend is either a **fixed** cost you can't
avoid, a **controllable** expense you chose, or an **asset** you bought. Flow
keeps those apart, shows your money as a small balance sheet, and turns
spending less into a game you play against your own past.

Everything stays on your phone. There is no account, no server and no
analytics. The database is encrypted, and the only way data leaves the
device is a backup file you export yourself with a passphrase.

## Features

### Sheet: your money at a glance
- A four-part balance sheet: **Income**, **Expenses** (split into fixed and
  controllable), **Assets** and **Liabilities**.
- A header showing the cash left this month after expenses and money moved
  into assets.
- An asset rate bar showing how much of your income went into assets.
- A spending-by-category donut chart for this week or this month.
- Recent entries with their notes. Hold an entry to edit its amount,
  category, fixed or controllable flag, date, time and note, or delete it.
- A Hide/Show toggle that masks every amount when someone is looking at
  your screen.

### Fast logging with the + keypad
- A large keypad for amounts, with categories you can search or create on
  the spot as fixed or controllable.
- Pick any past date from a calendar (no future dates). Choose **Now**,
  **No time** or a set time. Back-dated entries default to No time.
- An optional note on every entry, such as the restaurant or how you
  travelled.
- Log an expense, income, an asset or a liability from the same screen.

### IOUs: who owes whom
- A people directory with one running balance per person. Debts in both
  directions net out automatically.
- **Split & Log**: split a bill evenly or by custom amounts. Your share is
  logged as an expense and the rest becomes IOUs.
- **Pay back**: repaying someone is logged as a fixed expense and settles the
  debt. It never counts against your controllable spending.
- **Got paid back**: settles what a friend owed you without counting it as
  income.
- Partial settlements, a full ledger per person, and a one-tap WhatsApp
  reminder.
- Money you're owed shows under Assets, and money you owe shows under
  Liabilities.

### UPI auto-drafts
- With notification access turned on, Flow reads UPI payment notifications
  from your bank's SMS, your bank's UPI alert emails and common UPI payment
  apps, and turns each payment into a **draft**.
- Both money out and money in are read. The same payment reported by SMS
  and by email shows up only once (matched on the UPI reference number).
- Review drafts in one place: confirm the category, set fixed or
  controllable, split it with friends, or log money in as income or a
  repayment. Dismiss anything that isn't yours.
- Only known bank message formats are read from SMS and email apps. Any
  notification that mentions an OTP, PIN, CVV or password is dropped before
  it's read. Drafts wait in an encrypted queue until you review them.

### Daily check-in
- A 9:30 PM reminder (you can change the time) to log the day. You can act
  on it from the notification itself: **+ Log expense**, **Zero-spend day**
  or **Snooze 30 min**.
- The reminder mentions pending UPI drafts, and the lock-screen text never
  shows amounts.

### Compete with yourself
- **Ghost Pace**: your controllable spending this week or month, drawn
  against your average from the last 4 weeks or 3 months. Beat the ghost
  and log the money you saved as an asset.
- A zero-spend streak (current and best), your record week, and which
  categories went up or down.
- A **weekly spending goal** that counts controllable spending only. Once a
  week Flow alerts you when you go over it, and the app turns red until the
  week resets.
- **Cooling-off wishlist**: put an impulse buy on hold for 48 hours, then
  choose *Still want it* or *Resisted*. Flow keeps count of what resisting
  saved you.

### Recurring bills
- Add monthly bills such as rent or subscriptions. Each one is logged as a
  fixed expense on its due day, once a month.

### Security and backup
- The database is encrypted with SQLCipher. Its key is kept in secure
  storage backed by the Android Keystore.
- An optional app lock that uses your fingerprint or screen lock when the
  app opens and after 60 seconds in the background.
- Screenshots and the recent-apps preview are blocked (FLAG_SECURE), and
  Android cloud backup is turned off.
- **Backup and restore**: export everything to a file encrypted with your
  passphrase (scrypt and AES-256-GCM), and restore it on a new phone.

## Tech

- Expo SDK 58, React Native, TypeScript and Expo Router
- `expo-sqlite` with SQLCipher. Amounts are stored as integer paise and
  shown with Indian digit grouping (₹1,00,000.00).
- A local Kotlin Expo module (`modules/upi-listener`) with a notification
  listener and a Keystore-encrypted draft queue
- `expo-notifications`, `expo-local-authentication` and `react-native-svg`
  for charts

## Project layout

| Path | What's there |
| --- | --- |
| `src/app/` | Screens: the Sheet, IOUs and Compete tabs, the logger, entry editing, UPI review, settings, bills, backup |
| `src/components/` | Shared UI: keypad, charts, pickers, the lock gate, the goal banner |
| `src/db/` | Schema migrations, queries, and the encrypted database setup |
| `src/lib/` | Plain logic with unit tests: money, splits, IOUs, goals, ghost pace, backup crypto |
| `src/services/` | Check-in notifications and their background actions |
| `modules/upi-listener/` | The Kotlin notification listener, parser and draft queue |
| `plugins/` | Config plugins for FLAG_SECURE and turning off Android backup |

## Getting started

```bash
npm install
npm test            # Jest unit and database tests (Node 22.13+)
npm run typecheck   # TypeScript
npx expo run:android
```

UPI auto-drafts, notifications and the app lock need a development or
release build. They don't work in Expo Go.

To build an installable APK with EAS:

```bash
eas build -p android --profile preview
```

To run the Kotlin parser and queue tests on a plain JVM:

```bash
cd modules/upi-listener/jvm-tests && gradle test
```

## Changing the database

Add a new SQL string to the end of `MIGRATIONS` in `src/db/schema.ts`. Never
edit a migration that has already run on a phone.
