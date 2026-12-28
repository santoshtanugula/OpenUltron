package com.ultron.phone

import android.app.Activity
import android.app.Notification
import android.app.PendingIntent
import android.app.RemoteInput
import android.content.ComponentName
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

@InvokeArg
class ReplyArgs {
    var key: String = ""
    var text: String = ""
}

/**
 * Your notifications, for frontend/src/lib/notices.ts: read when you ask, answered after your yes.
 * Android shows its own page to allow it, the first time you ask. Nothing is stored here, and no AI sees them
 * unless you ask for drafts (frontend/src/lib/pile.ts).
 */
@TauriPlugin
class NoticePlugin(private val activity: Activity) : Plugin(activity) {
    private val me = ComponentName(activity, NoticeService::class.java)

    /** state: old (Android 7.0), off (not allowed yet), waking (allowed, not connected yet), ready. With ready: what is waiting, newest first. */
    @Command
    fun list(invoke: Invoke) {
        val allowed = Settings.Secure.getString(activity.contentResolver, "enabled_notification_listeners").orEmpty()
            .split(':').any { ComponentName.unflattenFromString(it) == me }
        val service = NoticeService.on
        val state = when {
            Build.VERSION.SDK_INT < Build.VERSION_CODES.N_MR1 -> "old"
            !allowed -> "off"
            service == null -> "waking"
            else -> "ready"
        }
        val items = JSArray()
        if (state == "ready") service?.waiting().orEmpty().sortedByDescending { it.postTime }.forEach { n -> notice(n)?.let(items::put) }
        // Android can drop the connection, for one after an update of Ultron.
        if (state == "waking") NotificationListenerService.requestRebind(me)
        invoke.resolve(JSObject().apply { put("state", state); put("items", items) })
    }

    /** Android's own page: only you can allow it there. */
    @Command
    fun allow(invoke: Invoke) {
        val all = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
        val one = Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS).putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, me.flattenToString())
        try {
            activity.startActivity(if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) one else all)
        } catch (_: Exception) {
            activity.startActivity(all)
        }
        invoke.resolve()
    }

    /** Answers a message the way its own Reply button does. */
    @Command
    fun reply(invoke: Invoke) {
        val a = invoke.parseArgs(ReplyArgs::class.java)
        val n = NoticeService.on?.waiting().orEmpty().find { it.key == a.key }
        val (send, box) = n?.let { answer(it.notification) } ?: return invoke.reject("gone")
        if (a.text.isBlank() || PilotRules.blocked(n.packageName, label(n.packageName))) return invoke.reject("no")
        val words = Intent().also { RemoteInput.addResultsToIntent(arrayOf(box), it, Bundle().apply { putCharSequence(box.resultKey, a.text) }) }
        try {
            send.send(activity, 0, words)
            invoke.resolve()
        } catch (_: PendingIntent.CanceledException) {
            invoke.reject("gone")
        }
    }

    private fun notice(n: StatusBarNotification): JSObject? {
        val it = n.notification
        val e = it.extras
        // Not Android's own hints; bank and password apps stay private, as with Pilot.
        if (n.packageName == activity.packageName || n.packageName == "android" || PilotRules.blocked(n.packageName, label(n.packageName)) || !NoticeRules.worthReading(it.flags, it.category)) return null
        val talk = NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(it)
        // Messages without a sender are your own.
        val lines = talk?.messages.orEmpty().filter { m -> m.person != null }.takeLast(3).mapNotNull { m -> m.text?.toString() }
        val text = lines.joinToString(". ").ifBlank { (e.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: e.getCharSequence(Notification.EXTRA_TEXT))?.toString().orEmpty() }
        val who = (e.getCharSequence(Notification.EXTRA_TITLE) ?: talk?.conversationTitle)?.toString().orEmpty()
        if (who.isBlank() && text.isBlank()) return null
        val app = label(n.packageName)
        // The talk so far, for a draft: what they wrote and what you answered.
        val said = talk?.messages.orEmpty().takeLast(8).mapNotNull { m -> m.text?.toString()?.takeIf(String::isNotBlank)?.let { t -> JSObject().apply { put("who", m.person?.name?.toString().orEmpty().take(80)); put("text", t.take(600)) } } }
        val code = NoticeRules.hasCode("$who $text") || said.any { m -> NoticeRules.hasCode(m.getString("text").orEmpty()) }
        return JSObject().apply {
            put("key", n.key)
            put("app", app)
            put("who", who.take(80))
            put("text", if (code) "" else text.take(600))
            put("code", code)
            put("chat", talk != null || it.category == Notification.CATEGORY_MESSAGE)
            put("canReply", answer(it) != null)
            put("group", talk?.isGroupConversation == true)
            put("said", JSArray().apply { if (!code) said.forEach { m -> put(m) } })
        }
    }

    private fun label(id: String): String = with(activity.packageManager) { try { getApplicationLabel(getApplicationInfo(id, 0)).toString() } catch (_: Exception) { "" } }

    private fun answer(n: Notification): Pair<PendingIntent, RemoteInput>? = n.actions.orEmpty().firstNotNullOfOrNull { a ->
        a.remoteInputs?.firstOrNull { it.allowFreeFormInput }?.let { a.actionIntent to it }
    }
}

/** Android starts it once you allow it, and only then. It keeps nothing: it is asked for what is waiting now. */
class NoticeService : NotificationListenerService() {
    override fun onListenerConnected() { on = this }
    override fun onListenerDisconnected() { on = null }
    override fun onDestroy() { on = null; super.onDestroy() }

    fun waiting(): List<StatusBarNotification> = try { activeNotifications.orEmpty().toList() } catch (_: SecurityException) { emptyList() }

    companion object {
        @Volatile var on: NoticeService? = null
    }
}

object NoticeRules {
    private val QUIET = setOf(
        Notification.CATEGORY_TRANSPORT, Notification.CATEGORY_PROGRESS, Notification.CATEGORY_SERVICE, Notification.CATEGORY_SYSTEM, Notification.CATEGORY_CALL,
    )

    /** Not music, downloads or an app that is running, and not a group's summary: its messages are there one by one. */
    fun worthReading(flags: Int, category: String?): Boolean =
        flags and (Notification.FLAG_ONGOING_EVENT or Notification.FLAG_FOREGROUND_SERVICE or Notification.FLAG_GROUP_SUMMARY) == 0 && category !in QUIET

    /** A login code or card number: others in the room shouldn't hear it. */
    fun hasCode(text: String): Boolean = PilotRules.redact(text) != text
}
