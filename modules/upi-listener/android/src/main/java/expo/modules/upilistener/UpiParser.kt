package expo.modules.upilistener

import kotlin.math.roundToLong

/**
 * Pure Kotlin parser (no Android imports) so it can be unit tested on a plain JVM.
 *
 * Two sources:
 * - Bank SMS, read from the SMS app's notification. The bank's three formats
 *   (UPI debit, UPI credit, "paid thru A/C") come from real message shapes. Only these
 *   exact shapes are parsed from an SMS app; nothing else in your SMS is kept.
 * - UPI payment app notifications. GUESS: that wording is
 *   still written from typical text, not captured from your phone.
 */
object UpiParser {

  // UPI payment apps this prototype listens to (one app from the plan is left out on purpose).
  val ALLOWED_PACKAGES: Map<String, String> = mapOf(
    "com.google.android.apps.nbu.paisa.user" to "GPay",
    "com.phonepe.app" to "PhonePe",
    "net.one97.paytm" to "Paytm",
    "in.org.npci.upiapp" to "BHIM",
  )

  // SMS apps whose notifications carry the bank's text message. Only bank-format
  // messages (see BANK_FORMATS) are parsed from these.
  val SMS_PACKAGES: Set<String> = setOf(
    "com.google.android.apps.messaging",
    "com.android.mms",
    "com.android.messaging",
    "com.samsung.android.messaging",
    "com.oneplus.mms",
    "com.truecaller",
  )

  // Email apps: the bank's UPI alert email shows up as a notification with the
  // start of the mail. Like SMS, only the bank formats are parsed from these.
  val EMAIL_PACKAGES: Set<String> = setOf(
    "com.google.android.gm",
    "com.microsoft.office.outlook",
    "com.samsung.android.email.provider",
  )

  fun isWatched(pkg: String): Boolean = pkg in ALLOWED_PACKAGES || pkg in SMS_PACKAGES || pkg in EMAIL_PACKAGES

  private const val NUM = """([\d,]+(?:\.\d{1,2})?)"""

  private class BankFormat(val regex: Regex, val direction: String)

  /**
   * Bank SMS formats (names and numbers below are made up):
   *  "Dear Customer, Acct XX123 Dr. INR 50.00 on 05/12/26 to Corner Cafe; UPI: 6123..; Bal INR 1,000.00..."
   *  "Dear Customer, Acct XX123 credited with INR 105.00 on 22/06/26 from A Friend; UPI6123..; Bal INR 1,105.00-Bank"
   *  "Rs.407.20 paid thru A/C XX123 on 21-5-26 21:22:03 to MOVIE TICKETS, UPI Ref 6123... If not done, SMS BLOCKUPI..."
   * Bank UPI alert email formats (names made up):
   *  "An amount of INR 15.00 has been DEBITED on 06/12/26 from your account XXX to CITY STORE with UPI Ref No.:6123.."
   *  "An amount of INR 2.00 has been CREDITED on 06/12/26 to your account XXX from ACME PAYOUTS with UPI Ref No.:6123.."
   * The email notification may be cut short, so the payee ends at "with UPI", a full stop or the end of the text.
   * Group 1 = amount, group 2 = payee or payer.
   */
  private val BANK_FORMATS = listOf(
    BankFormat(Regex("""(?i)\bAcct\s+\S+\s+Dr\.?\s*INR\s*$NUM\s+on\s+[\d/-]+\s+to\s+(.+?)\s*;\s*UPI"""), "debit"),
    BankFormat(Regex("""(?i)\bAcct\s+\S+\s+credited\s+with\s+INR\s*$NUM\s+on\s+[\d/-]+\s+from\s+(.+?)\s*;\s*UPI"""), "credit"),
    BankFormat(Regex("""(?i)\bRs\.?\s*$NUM\s+paid\s+thru\s+A/C\s+\S+\s+on\s+[\d/-]+(?:\s+[\d:]+)?\s+to\s+(.+?)\s*,\s*UPI\s+Ref"""), "debit"),
    BankFormat(Regex("""(?i)\bamount\s+of\s+INR\s*$NUM\s+has\s+been\s+DEBITED\s+on\s+[\d/-]+\s+from\s+your\s+(?:account|a/c)\s+\S+\s+to\s+(.+?)(?=\s+with\s+UPI|\.\s|\.?$)"""), "debit"),
    BankFormat(Regex("""(?i)\bamount\s+of\s+INR\s*$NUM\s+has\s+been\s+CREDITED\s+on\s+[\d/-]+\s+to\s+your\s+(?:account|a/c)\s+\S+\s+from\s+(.+?)(?=\s+with\s+UPI|\.\s|\.?$)"""), "credit"),
  )

  // The UPI reference number in any of the bank formats ("UPI: 6123..", "UPI6123..",
  // "UPI Ref 6123..", "UPI Ref No.:6123.."). Used to drop the same payment reported
  // by both SMS and email.
  private val UPI_REF = Regex("""(?i)\bUPI\s*(?:Ref(?:erence)?\s*(?:No\.?)?)?\s*[:.]?\s*(\d{10,16})\b""")

  fun upiRef(text: String): String? = UPI_REF.find(text)?.groupValues?.get(1)

  // A bank message about a payment that didn't go through is never a draft.
  private val BANK_IGNORE = Regex("""(?i)\b(?:failed|declined|reversed|unsuccessful)\b""")

  private const val AMOUNT = """(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)"""

  // Verb first: "Paid ₹250", "Debited Rs. 1,240.50", "Sent INR 99", "Payment of ₹50"
  private val VERB_FIRST = Regex("""(?i)(?:paid|debited|sent|spent|payment of)\s+$AMOUNT""")

  // Amount first: "₹250 paid to Ravi", "Rs 99 sent to ...", "₹40 debited"
  private val AMOUNT_FIRST = Regex("""(?i)$AMOUNT\s+(?:paid|sent|debited|spent)\b""")

  // Ignore credits, refunds, failures, requests, cashback, reminders.
  private val IGNORE = Regex(
    """(?i)\b(?:received|credited|refund(?:ed)?|failed|declined|requested|collect request|cashback|reminder|pending|reversed)\b"""
  )

  // Authentication messages are never parsed, even from an allowlisted app, so an
  // OTP or PIN never reaches the regexes below or any storage.
  private val SENSITIVE = Regex(
    """(?i)\b(?:otp|one[- ]?time[- ]?pass(?:word|code)|verification code|security code|cvv|m-?pin|upi[- ]?pin|passcode|password|secret)\b"""
  )

  /** Field caps, applied before anything is written to storage. */
  const val MAX_MERCHANT = 100
  const val MAX_RAW = 200
  const val SENSITIVE_EMAIL_SPAN = 400

  // "to Asha Rao" / "to CITY STORE." – stops at punctuation, "via", "using", "on", "from".
  private val MERCHANT = Regex("""(?i)\bto\s+([A-Za-z0-9&'@._ -]{2,40}?)(?=\s+(?:via|using|on|from|for|ref)\b|[.,!\n]|$)""")

  /** direction: "debit" (money out, an expense) or "credit" (money in). */
  data class Parsed(
    val amountPaise: Long,
    val merchant: String,
    val rawText: String,
    val direction: String = "debit",
    /** UPI reference number when the text has one; the same payment by SMS and email shares it. */
    val upiRef: String? = null,
  )

  fun parse(pkg: String, title: String, text: String, bigText: String): Parsed? {
    if (!isWatched(pkg)) return null
    // bigText usually contains text; use it instead of doubling it up.
    val body = if (bigText.isNotBlank()) bigText else text
    val combined = "$title $body".trim()
    if (combined.isBlank()) return null
    // Emails often end with a "never share your OTP/PIN" footer, so for email only
    // the start of the mail (where the transaction is, and all we ever store) is checked.
    val checked = if (pkg in EMAIL_PACKAGES) combined.take(SENSITIVE_EMAIL_SPAN) else combined
    if (SENSITIVE.containsMatchIn(checked)) return null

    // Bank formats are tried for every watched app (a UPI app may show the
    // bank's text too), but they are the only thing parsed from SMS and email apps.
    // Email notifications put the subject in the title and the mail start in the
    // text, so the whole notification is searched.
    parseBank(body.ifBlank { combined })?.let { return it }
    if (body.isNotBlank()) parseBank(combined)?.let { return it }
    if (pkg !in ALLOWED_PACKAGES) return null

    if (IGNORE.containsMatchIn(combined)) return null

    val match = VERB_FIRST.find(combined) ?: AMOUNT_FIRST.find(combined) ?: return null
    val amountPaise = toPaise(match.groupValues[1]) ?: return null
    if (amountPaise <= 0L) return null

    val merchant = clean(MERCHANT.find(combined)?.groupValues?.get(1) ?: "", MAX_MERCHANT)
      .ifBlank { clean(title, MAX_MERCHANT) } // GUESS: title is often the payee
      .ifBlank { "UPI payment" }
    return Parsed(amountPaise, merchant, clean(combined, MAX_RAW))
  }

  private fun parseBank(body: String): Parsed? {
    if (BANK_IGNORE.containsMatchIn(body)) return null
    for (f in BANK_FORMATS) {
      val m = f.regex.find(body) ?: continue
      val amountPaise = toPaise(m.groupValues[1]) ?: continue
      if (amountPaise <= 0L) continue
      val who = clean(m.groupValues[2], MAX_MERCHANT).ifBlank { if (f.direction == "credit") "UPI credit" else "UPI payment" }
      return Parsed(amountPaise, who, clean(body, MAX_RAW), f.direction, upiRef(body))
    }
    return null
  }

  /** Notification text is untrusted: drop control characters, collapse whitespace, cap length. */
  fun clean(s: String, max: Int): String =
    s.replace(Regex("""[\p{Cc}\p{Cf}]"""), " ").replace(Regex("""\s+"""), " ").trim().take(max).trim()

  /** "1,240.5" -> 124050. Exact string math, no floating point. */
  fun toPaise(raw: String): Long? {
    val clean = raw.replace(",", "")
    val parts = clean.split(".")
    if (parts.isEmpty() || parts.size > 2 || parts[0].isEmpty()) return null
    val rupees = parts[0].toLongOrNull() ?: return null
    val paise = when {
      parts.size == 1 -> 0L
      else -> parts[1].padEnd(2, '0').take(2).toLongOrNull() ?: return null
    }
    return rupees * 100 + paise
  }
}
