import expo.modules.upilistener.*
import org.json.JSONArray
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import kotlin.test.*

const val GPAY = "com.google.android.apps.nbu.paisa.user"
const val PHONEPE = "com.phonepe.app"
const val PAYTM = "net.one97.paytm"
const val BHIM = "in.org.npci.upiapp"
const val SMS = "com.google.android.apps.messaging"

// Bank SMS shapes (names, balances, account digits and refs are made up).
const val BANK_DR = "Dear Customer, Acct XX1234 Dr. INR 50.00 on 05/12/26 to Corner Cafe; UPI: 633912345678; Bal INR 1,000.00.Not you?SMS BLOCKUPI to 1800000000-Bank"
const val BANK_CR = "Dear Customer, Acct XX1234 credited with INR 105.00 on 22/06/26 from Asha Rao; UPI633912345678; Bal INR 1,105.00-Bank"
const val BANK_PAID = "Rs.407.20 paid thru A/C XX1234 on 21-5-26 21:22:03 to MOVIE TICKETS, UPI Ref 633912345678. If not done, SMS BLOCKUPI to 1800000000.-Bank"

// Bank UPI alert email shapes (names, account digits and refs are made up).
const val GMAIL = "com.google.android.gm"
const val MAIL_DR = "Dear Customer,\n\nThanking you for banking with us.\n\nAn amount of INR 15.00 has been DEBITED on 06/12/26 from your account XX1234 to CITY STORE with UPI Ref No.:633911112222. Total Available Balance INR 985.00.To report fraud & stop further debit transaction, Call : 18001030."
const val MAIL_CR = "Dear Customer,\n\nThanking you for banking with us.\n\nAn amount of INR 2.00 has been CREDITED on 06/12/26 to your account  XX1234 from ACME PAYOUTS with UPI Ref No.:633933334444. Total Available Balance INR 1,002.00.If you are not expecting this credit or suspect any fraudulent activity, please contact: 18000000"

class BankEmailTests {
  @Test fun debitEmail() {
    val p = assertNotNull(UpiParser.parse(GMAIL, "Your Bank", "UPI transaction alert", MAIL_DR))
    assertEquals(1500L, p.amountPaise); assertEquals("CITY STORE", p.merchant)
    assertEquals("debit", p.direction); assertEquals("633911112222", p.upiRef)
  }

  @Test fun creditEmail() {
    val p = assertNotNull(UpiParser.parse(GMAIL, "Your Bank", "", MAIL_CR))
    assertEquals(200L, p.amountPaise); assertEquals("ACME PAYOUTS", p.merchant)
    assertEquals("credit", p.direction); assertEquals("633933334444", p.upiRef)
  }

  @Test fun shortPreviewStillParses() {
    // Collapsed email notification: subject as title, the mail start as text, cut off mid-sentence.
    val cut = MAIL_DR.substring(0, MAIL_DR.indexOf(" with UPI"))
    val p = assertNotNull(UpiParser.parse(GMAIL, "Your Bank", cut, ""))
    assertEquals(1500L, p.amountPaise); assertEquals("CITY STORE", p.merchant); assertNull(p.upiRef)
    val cut2 = MAIL_CR.substring(0, MAIL_CR.indexOf("ACME") + 4)
    assertEquals("ACME", assertNotNull(UpiParser.parse(GMAIL, "", cut2, "")).merchant)
  }

  @Test fun otherMailIsIgnored() {
    assertNull(UpiParser.parse(GMAIL, "Food App", "Your order of ₹250 is on the way", ""))
    assertNull(UpiParser.parse(GMAIL, "Shop", "Paid ₹500 to Ravi", ""))
    assertNull(UpiParser.parse(GMAIL, "Bank", "Your OTP is 482910 for INR 500", ""))
    assertNull(UpiParser.parse("com.whatsapp", "", MAIL_DR, ""))
  }

  @Test fun otpFooterFarDownDoesNotDropTheAlert() {
    val withFooter = MAIL_DR + " ".repeat(300) + "Never share your OTP, PIN or password with anyone."
    assertNotNull(UpiParser.parse(GMAIL, "Your Bank", "", withFooter))
  }

  @Test fun outlookToo() {
    assertNotNull(UpiParser.parse("com.microsoft.office.outlook", "Your Bank", "", MAIL_CR))
  }

  @Test fun smsAndEmailForTheSamePaymentQueueOnce() {
    val sms = "Dear Customer, Acct XX1234 Dr. INR 15.00 on 06/12/26 to CITY STORE; UPI: 633911112222; Bal INR 985.00.Not you?SMS BLOCKUPI to 1800000000-Bank"
    val q = DraftQueue(MemStore(), dedupeWindowMs = 0)
    val a = assertNotNull(UpiParser.parse(SMS, "BANK", sms, ""))
    assertEquals("633911112222", a.upiRef)
    assertNotNull(q.append(SMS, a, 1L))
    assertNull(q.append(GMAIL, assertNotNull(UpiParser.parse(GMAIL, "Your Bank", "", MAIL_DR)), 60_000L))
    val drafts = JSONArray(q.peek())
    assertEquals(1, drafts.length()); assertEquals("633911112222", drafts.getJSONObject(0).getString("upiRef"))
  }
}

class BankSmsTests {
  @Test fun upiDebit() {
    val p = assertNotNull(UpiParser.parse(SMS, "BANK", BANK_DR, ""))
    assertEquals(5000L, p.amountPaise); assertEquals("Corner Cafe", p.merchant); assertEquals("debit", p.direction)
  }

  @Test fun upiCredit() {
    val p = assertNotNull(UpiParser.parse(SMS, "JD-BANK-S", BANK_CR, ""))
    assertEquals(10500L, p.amountPaise); assertEquals("Asha Rao", p.merchant); assertEquals("credit", p.direction)
  }

  @Test fun paidThruAccount() {
    val p = assertNotNull(UpiParser.parse(SMS, "BANK", "", BANK_PAID))
    assertEquals(40720L, p.amountPaise); assertEquals("MOVIE TICKETS", p.merchant); assertEquals("debit", p.direction)
  }

  @Test fun bigAmountsAndOtherSmsApps() {
    val big = BANK_DR.replace("INR 50.00", "INR 1,25,000.5")
    for (pkg in listOf("com.samsung.android.messaging", "com.android.mms")) {
      val p = assertNotNull(UpiParser.parse(pkg, "BANK", big, ""), pkg)
      assertEquals(12500050L, p.amountPaise)
    }
  }

  @Test fun balanceIsNeverTakenAsTheAmount() {
    val p = assertNotNull(UpiParser.parse(SMS, "", BANK_CR, ""))
    assertNotEquals(66491L, p.amountPaise)
  }

  @Test fun failedOrReversedIsIgnored() {
    assertNull(UpiParser.parse(SMS, "", BANK_DR.replace("Dear Customer,", "Dear Customer, reversed:"), ""))
  }

  @Test fun upiRefsFromAllSmsShapes() {
    assertEquals("633912345678", UpiParser.parse(SMS, "", BANK_DR, "")?.upiRef)
    assertEquals("633912345678", UpiParser.parse(SMS, "", BANK_CR, "")?.upiRef)
    assertEquals("633912345678", UpiParser.parse(SMS, "", BANK_PAID, "")?.upiRef)
  }

  @Test fun queueKeepsDirection() {
    val q = DraftQueue(MemStore())
    q.append(SMS, assertNotNull(UpiParser.parse(SMS, "", BANK_CR, "")), 1L)
    assertEquals("credit", JSONArray(q.peek()).getJSONObject(0).getString("direction"))
  }
}

class ParserTests {
  // GUESS: sample wording, not captured from real phones.
  @Test fun debits() {
    val cases = listOf(
      Triple(GPAY, "Asha Rao" to "You paid ₹250 to Asha Rao", 25000L to "Asha Rao"),
      Triple(PHONEPE, "Payment successful" to "Paid ₹1,240.50 to FOOD ORDER.", 124050L to "FOOD ORDER"),
      Triple(PAYTM, "Paytm" to "Rs. 99 sent to Tea Stall via UPI", 9900L to "Tea Stall"),
      Triple(BHIM, "BHIM" to "Your a/c debited INR 40.5 to KIRANA STORE", 4050L to "KIRANA STORE"),
      Triple(GPAY, "Food App" to "₹320 paid successfully", 32000L to "Food App"),
    )
    for ((pkg, n, want) in cases) {
      val p = assertNotNull(UpiParser.parse(pkg, n.first, n.second, ""), n.second)
      assertEquals(want.first, p.amountPaise, n.second)
      assertEquals(want.second, p.merchant, n.second)
    }
  }

  @Test fun ignores() {
    listOf(
      "You received ₹500 from Ravi", "₹200 credited to your account", "Refund of ₹99 processed",
      "Payment of ₹250 failed", "Ravi requested ₹300", "You won ₹10 cashback on paid ₹100",
      "Payment of ₹50 is pending",
    ).forEach { assertNull(UpiParser.parse(GPAY, "", it, ""), it) }
    assertNull(UpiParser.parse("com.whatsapp", "", "Paid ₹250 to Ravi", ""))
    assertNull(UpiParser.parse(GPAY, "Offer", "Get 10% off on your next payment", ""))
  }

  @Test fun paise() {
    assertEquals(25050L, UpiParser.toPaise("250.50"))
    assertEquals(25050L, UpiParser.toPaise("250.5"))
    assertEquals(100000000L, UpiParser.toPaise("10,00,000"))
    assertEquals(1L, UpiParser.toPaise("0.01"))
  }
}

/** Mimics SharedPreferences: in-memory map, each call individually thread-safe. */
class MemStore : DraftStore {
  private val m = java.util.concurrent.ConcurrentHashMap<String, Any>()
  override fun getString(key: String) = m[key] as String?
  override fun getLong(key: String) = (m[key] as Long?) ?: 0L
  override fun putAll(drafts: String, lastSig: String?, lastTime: Long?) {
    m[DraftQueue.KEY_DRAFTS] = drafts
    lastSig?.let { m[DraftQueue.KEY_LAST_SIG] = it }
    lastTime?.let { m[DraftQueue.KEY_LAST_TIME] = it }
  }
}

class QueueTests {
  private fun p(paise: Long, who: String = "X") = UpiParser.Parsed(paise, who, "raw")

  @Test fun dedupeSamePaymentWithin10s() {
    val q = DraftQueue(MemStore())
    assertNotNull(q.append(GPAY, p(1000, "Ravi"), 1_000))
    assertNull(q.append(GPAY, p(1000, "Ravi"), 5_000))         // repeat notification
    assertNotNull(q.append(GPAY, p(1000, "Asha"), 6_000))       // different payee, kept
    assertNotNull(q.append(GPAY, p(1000, "Asha"), 20_000))      // later, kept
    assertEquals(3, JSONArray(q.peek()).length())
  }

  @Test fun ackRemovesOnlyAcked() {
    val q = DraftQueue(MemStore())
    val a = q.append(GPAY, p(100), 0)!!
    val seen = JSONArray(q.peek())
    val b = q.append(PAYTM, p(200), 1)!!                         // arrives after peek
    assertEquals(1, q.ack(listOf(seen.getJSONObject(0).getString("uid"))))
    val left = JSONArray(q.peek())
    assertEquals(1, left.length()); assertEquals(b, left.getJSONObject(0).getString("uid"))
    assertNotEquals(a, b)
  }

  @Test fun unackedDraftsSurviveACrashBeforeAck() {
    val q = DraftQueue(MemStore())
    q.append(GPAY, p(100), 0)
    JSONArray(q.peek())                 // JS read them, then the app was killed
    assertEquals(1, JSONArray(q.peek()).length())
  }

  /**
   * The plan's consumePendingDrafts(): read the JSON, then write "[]".
   * [between] runs at the point where the listener thread can get scheduled.
   */
  private fun oldConsume(s: MemStore, between: () -> Unit): Int {
    val json = s.getString(DraftQueue.KEY_DRAFTS) ?: "[]"
    between()
    s.putAll("[]", null, null)
    return JSONArray(json).length()
  }

  private fun race(n: Int, append: (Int) -> Unit, drain: () -> Int, remaining: () -> Int): Int {
    val pool = Executors.newFixedThreadPool(2)
    val go = CountDownLatch(1)
    var drained = 0
    val f1 = pool.submit { go.await(); repeat(n) { append(it) } }
    val f2 = pool.submit { go.await(); repeat(n) { drained += drain() } }
    go.countDown(); f1.get(); f2.get(); pool.shutdown()
    return drained + remaining()
  }

  @Test fun oldCodeLosesADraftThatArrivesMidDrain() {
    val s = MemStore()
    val q = DraftQueue(s)
    q.append(GPAY, p(100, "a"), 0)
    val drained = oldConsume(s) { q.append(PHONEPE, p(200, "b"), 1) }
    assertEquals(1, drained)
    assertEquals(0, JSONArray(q.peek()).length(), "the ₹2 draft was wiped by the clear")
  }

  @Test fun newCodeLosesNothing() {
    val n = 5_000
    val q = DraftQueue(MemStore(), dedupeWindowMs = 0)
    val total = race(n,
      { q.append(GPAY, p(it + 1L, "m$it"), it.toLong()) },
      { val a = JSONArray(q.peek()); val ids = (0 until a.length()).map { a.getJSONObject(it).getString("uid") }; q.ack(ids) },
      { JSONArray(q.peek()).length() })
    println("NEW: appended $n, recovered $total")
    assertEquals(n, total)
  }
}

/** Checklist tests 1 and 2, plus field caps, at the parser level. */
class SecurityParserTests {
  @Test fun authenticationMessagesAreDroppedEvenFromUpiApps() {
    listOf(
      "Your OTP is 482910 for Rs. 500",
      "Paid ₹500 to Ravi. Never share your OTP with anyone",
      "482910 is your one-time password to pay Rs 500",
      "Use verification code 1234 to confirm payment of ₹99 sent to Shop",
      "Enter UPI PIN to complete: ₹250 paid to Ravi",
      "Do not share your MPIN. ₹40 debited",
      "CVV required for ₹100 spent at Amazon",
    ).forEach { msg ->
      for (pkg in listOf(GPAY, PHONEPE, PAYTM, BHIM)) assertNull(UpiParser.parse(pkg, "", msg, ""), "$pkg: $msg")
    }
  }

  @Test fun nonUpiAppsAreDropped() {
    assertNull(UpiParser.parse("com.whatsapp", "Bank", "Paid ₹500 to Ravi", ""))
    assertNull(UpiParser.parse("com.whatsapp", "BANK", BANK_DR, ""))
    for (pkg in listOf(SMS, "com.android.mms")) {
      assertNull(UpiParser.parse(pkg, "Bank", "Your OTP is 482910 for Rs. 500", ""))
      // Only bank formats are read from an SMS app, never generic text.
      assertNull(UpiParser.parse(pkg, "Ravi", "Paid ₹500 to Ravi", ""))
      assertNull(UpiParser.parse(pkg, "Mom", "Rs 200 sent to you, buy milk", ""))
    }
  }

  @Test fun bankSmsWithOtpIsDropped() {
    assertNull(UpiParser.parse(SMS, "BANK", "$BANK_DR Do not share OTP", ""))
  }

  @Test fun creditsAndRefundsFromTheChecklistAreIgnored() {
    for (msg in listOf("Received ₹500", "Refund of Rs. 250 processed")) assertNull(UpiParser.parse(GPAY, "", msg, ""), msg)
  }

  @Test fun fieldsAreCappedAndCleaned() {
    val longTitle = "A".repeat(500)
    val p = assertNotNull(UpiParser.parse(GPAY, longTitle, "₹320 paid successfully", ""))
    assertEquals(UpiParser.MAX_MERCHANT, p.merchant.length)
    assertTrue(p.rawText.length <= UpiParser.MAX_RAW)

    val sneaky = assertNotNull(UpiParser.parse(GPAY, "Evil‮\u0000Shop\n\nline2", "₹10 paid successfully", ""))
    assertEquals("Evil Shop line2", sneaky.merchant)
  }

  @Test fun sqlLookingPayeeIsKeptAsPlainText() {
    val p = assertNotNull(UpiParser.parse(GPAY, "", "Paid ₹1 to Coffee'); DROP TABLE transactions;--", ""))
    assertEquals(100L, p.amountPaise)
    assertTrue(p.rawText.contains("DROP TABLE"))
  }
}

/** Step 4: the native queue is encrypted at rest. */
class EncryptedStoreTests {
  private fun key(): javax.crypto.SecretKey =
    javax.crypto.KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()

  @Test fun roundTripAndFreshIvEachTime() {
    val c = AesGcmCipher(key().let { k -> { k } })
    val a = c.encrypt("hello ₹250")
    assertEquals("hello ₹250", c.decrypt(a))
    assertNotEquals(a, c.encrypt("hello ₹250"))
  }

  @Test fun tamperingIsDetected() {
    val c = AesGcmCipher(key().let { k -> { k } })
    val e = c.encrypt("Ravi 25000")
    val flipped = e.dropLast(1) + (if (e.last() == '0') '1' else '0')
    assertFails { c.decrypt(flipped) }
  }

  @Test fun queueContentsAreNotReadableInTheUnderlyingStore() {
    val raw = MemStore()
    val q = DraftQueue(EncryptingDraftStore(raw, AesGcmCipher(key().let { k -> { k } })))
    val uid = assertNotNull(q.append(GPAY, UpiParser.Parsed(25000, "Asha Rao", "You paid ₹250 to Asha Rao"), 1L))
    for (k in listOf(DraftQueue.KEY_DRAFTS, DraftQueue.KEY_LAST_SIG)) {
      val stored = assertNotNull(raw.getString(k))
      assertFalse(stored.contains("Ravi"), k)
      assertFalse(stored.contains("25000"), k)
    }
    val peeked = JSONArray(q.peek())
    assertEquals("Asha Rao", peeked.getJSONObject(0).getString("merchant"))
    assertEquals(1, q.ack(listOf(uid)))
    assertEquals(0, JSONArray(q.peek()).length())
  }

  @Test fun plainValuesFromBeforeEncryptionAreStillRead() {
    val raw = MemStore()
    DraftQueue(raw).append(GPAY, UpiParser.Parsed(100, "Old", "raw"), 1L)
    val q = DraftQueue(EncryptingDraftStore(raw, AesGcmCipher(key().let { k -> { k } })))
    assertEquals(1, JSONArray(q.peek()).length())
  }

  @Test fun aLostKeyEmptiesTheQueueInsteadOfCrashing() {
    val raw = MemStore()
    DraftQueue(EncryptingDraftStore(raw, AesGcmCipher(key().let { k -> { k } })))
      .append(GPAY, UpiParser.Parsed(100, "X", "raw"), 1L)
    val q = DraftQueue(EncryptingDraftStore(raw, AesGcmCipher(key().let { k -> { k } })))
    assertEquals(0, JSONArray(q.peek()).length())
    assertNotNull(q.append(GPAY, UpiParser.Parsed(200, "Y", "raw"), 50_000L))
  }
}
