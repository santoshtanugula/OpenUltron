package com.ultron.phone

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.RingtoneManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import java.util.Calendar
import org.json.JSONArray
import org.json.JSONObject

/** One time Ultron rings you. days: bit 0 is Sunday; 0 means once. minute = of the day, for the repeating ones. about = your words, "to call the bank". */
data class Ring(val id: Int, val at: Long, val days: Int = 0, val about: String = "", val minute: Int = 0)

/** Plain functions with no Android in them, so RingsTest checks them on any PC. */
object RingRules {
    /** The next time after *now* a repeating ring is due; null for one that rings once. */
    fun next(r: Ring, now: Long): Long? {
        if (r.days and 127 == 0) return null
        val c = Calendar.getInstance().apply {
            timeInMillis = now
            set(Calendar.HOUR_OF_DAY, r.minute / 60); set(Calendar.MINUTE, r.minute % 60); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
        }
        while (c.timeInMillis <= now || r.days shr (c.get(Calendar.DAY_OF_WEEK) - 1) and 1 == 0) c.add(Calendar.DAY_OF_MONTH, 1)
        return c.timeInMillis
    }
}

/** When Ultron rings: kept in the app, and handed to Android's alarm clock, which wakes a sleeping phone. */
class Rings(private val context: Context) {
    private val kept = context.getSharedPreferences("rings", Context.MODE_PRIVATE)
    private val alarms get() = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    private val notes get() = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    fun all(): List<Ring> = try {
        val a = JSONArray(kept.getString("all", "[]"))
        (0 until a.length()).map { a.getJSONObject(it).run { Ring(getInt("id"), getLong("at"), getInt("days"), getString("about"), getInt("minute")) } }
    } catch (_: Exception) { emptyList() }

    private fun save(rings: List<Ring>) = kept.edit().putString("all", JSONArray(rings.map {
        JSONObject().put("id", it.id).put("at", it.at).put("days", it.days).put("about", it.about).put("minute", it.minute)
    }).toString()).commit()

    private fun due(id: Int) = PendingIntent.getBroadcast(context, id, Intent(context, RingReceiver::class.java).setAction(DUE).putExtra("id", id), FLAGS)

    private fun arm(r: Ring) {
        val open = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java), FLAGS)
        alarms.setAlarmClock(AlarmManager.AlarmClockInfo(r.at, open), due(r.id))
    }

    fun add(at: Long, days: Int, about: String): Ring {
        val r = Ring((all().maxOfOrNull { it.id } ?: 0) + 1, at, days, about, Calendar.getInstance().run { timeInMillis = at; get(Calendar.HOUR_OF_DAY) * 60 + get(Calendar.MINUTE) })
        arm(r) // first: if Android refuses, nothing is kept that will never ring
        save(all() + r)
        return r
    }

    fun drop(ids: Collection<Int>) {
        ids.forEach { alarms.cancel(due(it)) }
        save(all().filter { it.id !in ids })
    }

    /** It is time. Null when it was cancelled meanwhile. A repeating one is set again at once. */
    fun take(id: Int): Ring? {
        val r = all().firstOrNull { it.id == id } ?: return null
        val again = RingRules.next(r, System.currentTimeMillis())?.let { r.copy(at = it) }
        save(all().filter { it.id != id } + listOfNotNull(again))
        again?.let { arm(it) }
        return r
    }

    /** After a restart, an update or a changed clock Android has forgotten the alarms. */
    fun armAll() {
        val now = System.currentTimeMillis()
        val was = all()
        // In another time zone "every day at 7" is still 7 on the clock.
        save(was.mapNotNull { r -> RingRules.next(r, now)?.let { r.copy(at = it) } ?: r.takeIf { it.at > now } })
        all().forEach { arm(it) }
        was.lastOrNull { it.at <= now }?.let { missed(it) } // the phone was off
    }

    // ------------------------------------------------------------- on the screen
    private fun channel(id: String, name: String, sound: Boolean) {
        if (Build.VERSION.SDK_INT < 26) return
        notes.createNotificationChannel(NotificationChannel(id, name, NotificationManager.IMPORTANCE_HIGH).apply {
            // Your ringtone, on the alarm's volume: it also wakes you when the phone is silent.
            if (sound) setSound(RINGTONE, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
            else setSound(null, null)
            enableVibration(sound)
            vibrationPattern = longArrayOf(0, 900, 900)
            lockscreenVisibility = NotificationCompat.VISIBILITY_PUBLIC
        })
    }

    private fun screen(r: Ring, answer: Boolean) = PendingIntent.getActivity(context, if (answer) 2 else 1,
        Intent(context, RingActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra("about", r.about).putExtra("answer", answer), FLAGS)

    /** Rings for 45 seconds, like someone calling: the whole screen when the phone is locked, a strip on top when you use it. */
    fun ring(r: Ring) {
        val busy = (context.getSystemService(Context.AUDIO_SERVICE) as AudioManager).mode != AudioManager.MODE_NORMAL
        if (busy) return missed(r) // you are talking to someone
        channel(CALL, "Ultron rings you", true)
        val decline = PendingIntent.getBroadcast(context, 3, Intent(context, RingReceiver::class.java).setAction(DECLINE), FLAGS)
        val gone = PendingIntent.getBroadcast(context, 4, Intent(context, RingReceiver::class.java).setAction(MISSED).putExtra("about", r.about), FLAGS)
        val ultron = Person.Builder().setName("Ultron").setImportant(true).build()
        // An alarm and not a call: Android 16 plays only those on the alarm's volume.
        val n = NotificationCompat.Builder(context, CALL).setSmallIcon(R.drawable.ic_ring).setContentTitle("Ultron").setContentText("is calling you")
            .setStyle(NotificationCompat.CallStyle.forIncomingCall(ultron, decline, screen(r, true)))
            .setFullScreenIntent(screen(r, false), true).setContentIntent(screen(r, false))
            .setCategory(NotificationCompat.CATEGORY_ALARM).setPriority(NotificationCompat.PRIORITY_MAX).setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true).setSound(RINGTONE, AudioManager.STREAM_ALARM).build()
        n.flags = n.flags or Notification.FLAG_INSISTENT // until you answer
        notes.cancel(MISSED_ID)
        notes.notify(RINGING_ID, n)
        ringing = true
        alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + LONG, gone)
    }

    fun quiet() {
        quietButStay()
        context.sendBroadcast(Intent(OVER).setPackage(context.packageName)) // closes the ringing screen
    }

    fun quietButStay() {
        ringing = false
        notes.cancel(RINGING_ID)
        alarms.cancel(PendingIntent.getBroadcast(context, 4, Intent(context, RingReceiver::class.java).setAction(MISSED), FLAGS))
    }

    fun missed(r: Ring) {
        channel(QUIET, "Calls you missed", false)
        notes.notify(MISSED_ID, NotificationCompat.Builder(context, QUIET).setSmallIcon(R.drawable.ic_ring)
            .setContentTitle("Missed call from Ultron").setContentText(if (r.about.isEmpty()) "Tap to talk." else "You asked me to ring you ${r.about}.")
            .setCategory(NotificationCompat.CATEGORY_MISSED_CALL).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setContentIntent(screen(r, true)).setAutoCancel(true).build())
    }

    companion object {
        const val DUE = "com.ultron.phone.RING_DUE"
        const val DECLINE = "com.ultron.phone.RING_DECLINE"
        const val MISSED = "com.ultron.phone.RING_MISSED"
        const val OVER = "com.ultron.phone.RING_OVER"
        private const val CALL = "ring"
        private const val QUIET = "missed"
        private const val RINGING_ID = 71
        private const val MISSED_ID = 72
        private const val LONG = 45_000L
        private const val FLAGS = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        private val RINGTONE get() = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
        @Volatile var ringing = false
        // Kept here and not in an intent: Android may still be starting the app when you pick up.
        @Volatile var answered: String? = null
    }
}

/** Android's alarm clock, "Decline", nobody answered, and the phone's restart. Only the phone itself can send these. */
class RingReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val rings = Rings(context)
        when (intent.action) {
            Rings.DUE -> rings.take(intent.getIntExtra("id", 0))?.let { rings.ring(it) }
            Rings.DECLINE -> rings.quiet()
            Rings.MISSED -> { rings.quiet(); rings.missed(Ring(0, 0, 0, intent.getStringExtra("about") ?: "")) }
            Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED, Intent.ACTION_TIME_CHANGED, Intent.ACTION_TIMEZONE_CHANGED -> rings.armAll()
        }
    }
}
