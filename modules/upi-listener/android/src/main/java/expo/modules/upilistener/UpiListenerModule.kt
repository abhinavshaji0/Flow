package expo.modules.upilistener

import android.content.Intent
import android.provider.Settings
import android.content.ComponentName
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class UpiListenerModule : Module() {
  private val context get() = requireNotNull(appContext.reactContext)
  private val queue by lazy { DraftQueue(KeystoreKey.draftStore(context)) }

  override fun definition() = ModuleDefinition {
    Name("UpiListener")

    Function("isPermissionGranted") {
      val enabled = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners") ?: ""
      enabled.split(":").mapNotNull { ComponentName.unflattenFromString(it) }
        .any { it.packageName == context.packageName }
    }

    Function("openNotificationSettings") {
      context.startActivity(
        Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      )
    }

    // Step 1 of the drain: returns queued drafts, removes nothing.
    Function("peekPendingDrafts") { queue.peek() }

    // Step 2: call only after the SQLite insert committed.
    Function("ackDrafts") { uids: List<String> -> queue.ack(uids) }
  }
}
