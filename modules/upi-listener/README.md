# upi-listener (prototype)

Local Expo module that reads your bank's UPI SMS and UPI alert emails (shown as
notifications by the SMS or email app; money out and money in) and UPI payment app
notifications, and queues them as drafts. From SMS and email apps only the bank
formats in `UpiParser.BANK_FORMATS` are read; any other SMS or email is ignored. Expo autolinks anything under `modules/`, so
there is no app.json change. It only works in a dev build (`npx expo run:android`
or an EAS development build), not in Expo Go.

## How a draft flows

1. `UpiNotificationListener` gets the notification, `UpiParser` pulls out the
   amount (integer paise) and payee, and `DraftQueue.append` stores it with a uid.
2. On app open, `syncUpiDrafts(db, upiDraftSource)` (src/db/queries/upi-drafts.ts)
   peeks the queue, inserts into `pending_upi_drafts` in one transaction, then acks
   those uids. Only acked drafts leave the native queue.

## The race this fixes

The plan's `consumePendingDrafts()` read the JSON and then wrote `"[]"`. A
notification landing between the two was wiped. Now every queue change runs under
one lock, and the queue is cleared by uid only after SQLite has committed. The JVM
test `oldCodeLosesADraftThatArrivesMidDrain` replays the old sequence and shows the
draft wiped; `newCodeLosesNothing` runs 5,000 appends against a concurrent drain
with no loss.

## Guesses to check on your phone

- The bank formats come from real message shapes. The UPI payment app wording is still guessed.
- The same payment from the bank SMS and the bank email is queued once (matched on the UPI
  reference number, natively and again in SQLite). A UPI app notification has no reference,
  so it can still double up with the bank's; dismiss the extra one.
- Email alerts are read from the notification only, so the email app must notify for the bank's mail
  (if it lands in Updates/Promotions, turn on notifications for that category or add a filter).
- Payee comes from "to <name>" in the text, else the notification title.
- Duplicate = same app, amount and payee within 10 seconds (the plan used app and
  amount only, which would merge two real ₹10 payments to different people).
- "pending" notifications are ignored; a payment that later succeeds should post a
  new notification.
- One UPI app listed in the plan is left out.

## Tests

- Kotlin parser and queue on a plain JVM: `cd modules/upi-listener/jvm-tests && gradle test`
- TypeScript sync against SQLite: `npm test`

The Android-only files (listener, module bridge, SharedPreferences store, KeystoreKey) have not
been compiled yet. The first `npx expo run:android` will be their first build.

## Security

- Only notifications from the allowlisted UPI payment, SMS and email apps are read; everything else is
  dropped on the first line of `onNotificationPosted`.
- Any notification mentioning an OTP, one-time password, verification or security
  code, CVV, MPIN, UPI PIN, passcode, password or secret is dropped before parsing.
- Payee is capped at 100 characters and the raw text at 200, with control and
  direction-override characters removed. `syncUpiDrafts` caps them again.
- The queue is encrypted at rest: `EncryptingDraftStore` wraps the SharedPreferences
  store with AES-256-GCM, using a key that lives in Android Keystore
  (`KeystoreKey`). Not `EncryptedSharedPreferences`, which Google deprecated.
  Values written before this change are still read, and re-written encrypted.
