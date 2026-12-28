package com.ultron.phone

/** How long each app was in front, from what Android noted (UsageEvents). Plain Kotlin: tested in ScreenTimeTest.kt. */
object ScreenTime {
    class Seen(val type: Int, val app: String, val at: Long)

    // UsageEvents.Event: ACTIVITY_RESUMED, ACTIVITY_PAUSED, SCREEN_NON_INTERACTIVE, DEVICE_SHUTDOWN.
    private const val SHOWN = 1
    private const val LEFT = 2
    private val DARK = setOf(16, 26)

    /** Milliseconds per app between *from* and *to*. One app is in front at a time: with a split screen, the one you touched last. */
    fun count(seen: List<Seen>, from: Long, to: Long): Map<String, Long> {
        val sum = mutableMapOf<String, Long>()
        var app: String? = null
        var since = 0L
        fun close(at: Long) {
            val ms = minOf(at, to) - maxOf(since, from)
            app?.let { if (ms > 0) sum[it] = (sum[it] ?: 0) + ms }
            app = null
        }
        for (s in seen) when {
            s.type == SHOWN -> { close(s.at); app = s.app; since = s.at }
            s.type in DARK || (s.type == LEFT && s.app == app) -> close(s.at)
        }
        close(to)
        return sum
    }

    fun one(app: String, ms: Long, day: String): String = when {
        ms <= 0 -> "You didn't use $app $day."
        else -> "You were on $app for ${span(ms)} $day."
    }

    fun all(total: Long, apps: List<Pair<String, Long>>, day: String): String {
        if (total <= 0) return "I see no screen time $day."
        val most = apps.filter { it.second >= 60_000 }.take(3).joinToString(", ") { "${it.first} ${span(it.second)}" }
        return "Your screen time $day is ${span(total)}.${if (most.isEmpty()) "" else " The most: $most."}"
    }

    private fun span(ms: Long) = if (ms < 60_000) "less than a minute" else CommandPlugin.span((ms / 60_000 * 60).toInt())
}
