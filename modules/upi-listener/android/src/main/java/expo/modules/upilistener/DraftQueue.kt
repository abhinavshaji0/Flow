package expo.modules.upilistener

import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

/** Tiny key-value abstraction so the queue can run on SharedPreferences or in a JVM test. */
interface DraftStore {
  fun getString(key: String): String?
  fun getLong(key: String): Long
  /** Must apply all three values together, in memory, before returning. */
  fun putAll(drafts: String, lastSig: String?, lastTime: Long?)
}

/**
 * The native side of the draft queue.
 *
 * Race in the plan: consumePendingDrafts() did getString(drafts) then putString("[]").
 * If the listener appended a draft between those two calls, the "[]" write wiped it.
 * The listener's own read-modify-write had the same problem against the clear.
 *
 * Fix, in two parts:
 *  1. Every read-modify-write of the queue runs under one process-wide lock, so an
 *     append and a drain can never interleave.
 *  2. Draining is two-step: peek() hands drafts to JS without removing them, and JS
 *     calls ack(ids) only after its SQLite insert has committed. If the app is killed
 *     between the two, the drafts are still queued and are re-delivered; JS uses
 *     INSERT OR IGNORE on the draft uid, so re-delivery never creates duplicates.
 *
 * Assumes the listener service runs in the app's own process (the manifest sets no
 * android:process). A JVM lock does not cover a second process.
 */
class DraftQueue(private val store: DraftStore, private val dedupeWindowMs: Long = 10_000L) {

  companion object {
    const val KEY_DRAFTS = "pending_drafts_json"
    const val KEY_LAST_SIG = "last_sig"
    const val KEY_LAST_TIME = "last_time"
    /** Shared by every DraftQueue instance in the process (listener + module). */
    private val LOCK = Any()
  }

  /** Returns the new draft's uid, or null when dropped as a duplicate. */
  fun append(
    sourceApp: String,
    parsed: UpiParser.Parsed,
    postedAt: Long,
    uid: String = UUID.randomUUID().toString(),
  ): String? = synchronized(LOCK) {
    // GUESS: same app + amount + payee within 10s is the same payment notified twice.
    // The plan used app + amount only, which would merge two real ₹10 payments to
    // different people made seconds apart.
    val signature = "$sourceApp:${parsed.direction}:${parsed.amountPaise}:${parsed.merchant.lowercase()}"
    val lastSig = store.getString(KEY_LAST_SIG)
    val lastTime = store.getLong(KEY_LAST_TIME)
    if (signature == lastSig && kotlin.math.abs(postedAt - lastTime) < dedupeWindowMs) {
      return@synchronized null
    }

    val drafts = readArray()
    // The same UPI payment reported twice (bank SMS and email): keep the first.
    if (parsed.upiRef != null) {
      for (i in 0 until drafts.length()) {
        if (drafts.optJSONObject(i)?.optString("upiRef") == parsed.upiRef) return@synchronized null
      }
    }
    drafts.put(JSONObject().apply {
      put("uid", uid)
      put("amountPaise", parsed.amountPaise)
      put("merchant", parsed.merchant)
      put("sourceApp", sourceApp)
      put("rawText", parsed.rawText)
      put("detectedAt", postedAt)
      put("direction", parsed.direction)
      parsed.upiRef?.let { put("upiRef", it) }
    })
    store.putAll(drafts.toString(), signature, postedAt)
    uid
  }

  /** Snapshot of queued drafts as a JSON array string. Does not remove anything. */
  fun peek(): String = synchronized(LOCK) { readArray().toString() }

  /** Removes the drafts whose uid is in [uids]. Anything appended meanwhile stays. */
  fun ack(uids: Collection<String>): Int = synchronized(LOCK) {
    if (uids.isEmpty()) return@synchronized 0
    val ids = uids.toHashSet()
    val current = readArray()
    val kept = JSONArray()
    var removed = 0
    for (i in 0 until current.length()) {
      val d = current.getJSONObject(i)
      if (d.optString("uid") in ids) removed++ else kept.put(d)
    }
    store.putAll(kept.toString(), null, null)
    removed
  }

  private fun readArray(): JSONArray =
    try { JSONArray(store.getString(KEY_DRAFTS) ?: "[]") } catch (e: Exception) { JSONArray() }
}
