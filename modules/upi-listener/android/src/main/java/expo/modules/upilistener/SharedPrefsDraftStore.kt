package expo.modules.upilistener

import android.content.Context
import android.content.SharedPreferences

class SharedPrefsDraftStore(context: Context) : DraftStore {
  companion object { const val PREFS_NAME = "richdad_upi_drafts_prefs" }

  private val prefs: SharedPreferences =
    context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  override fun getString(key: String): String? = prefs.getString(key, null)
  override fun getLong(key: String): Long = prefs.getLong(key, 0L)

  override fun putAll(drafts: String, lastSig: String?, lastTime: Long?) {
    val e = prefs.edit().putString(DraftQueue.KEY_DRAFTS, drafts)
    if (lastSig != null) e.putString(DraftQueue.KEY_LAST_SIG, lastSig)
    if (lastTime != null) e.putLong(DraftQueue.KEY_LAST_TIME, lastTime)
    // commit() writes to disk before returning, so a draft survives the process being
    // killed right after the notification. It is a few ms on the listener's thread.
    e.commit()
  }
}
