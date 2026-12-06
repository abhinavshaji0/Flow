package expo.modules.upilistener

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

class UpiNotificationListener : NotificationListenerService() {

  private val queue by lazy { DraftQueue(KeystoreKey.draftStore(this)) }

  override fun onNotificationPosted(sbn: StatusBarNotification) {
    val pkg = sbn.packageName ?: return
    if (!UpiParser.isWatched(pkg)) return
    // Skip group summaries; the child notification carries the real text.
    if (sbn.notification.flags and Notification.FLAG_GROUP_SUMMARY != 0) return

    val extras = sbn.notification.extras
    val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: ""
    val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString() ?: ""
    val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString() ?: ""

    val parsed = UpiParser.parse(pkg, title, text, bigText) ?: return
    queue.append(pkg, parsed, sbn.postTime)
  }
}
