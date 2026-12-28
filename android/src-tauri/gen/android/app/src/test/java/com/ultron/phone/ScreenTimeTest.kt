package com.ultron.phone

import org.junit.Assert.assertEquals
import org.junit.Test

class ScreenTimeTest {
    private val min = 60_000L
    private fun count(vararg e: Triple<Int, String, Long>) = ScreenTime.count(e.map { ScreenTime.Seen(it.first, it.second, it.third * min) }, 100 * min, 200 * min).mapValues { it.value / min }

    @Test fun addsUpWhatWasInFront() {
        assertEquals(mapOf("a" to 15L, "b" to 20L), count(Triple(1, "a", 110), Triple(2, "a", 120), Triple(1, "b", 120), Triple(2, "b", 140), Triple(1, "a", 140), Triple(2, "a", 145)))
    }

    @Test fun stopsWhenTheScreenGoesDark() = assertEquals(mapOf("a" to 5L), count(Triple(1, "a", 110), Triple(16, "android", 115), Triple(2, "a", 150)))

    @Test fun cutsAtMidnightAndNow() = assertEquals(mapOf("a" to 10L, "b" to 5L), count(Triple(1, "a", 80), Triple(2, "a", 110), Triple(1, "b", 195)))

    @Test fun anotherWindowOfTheSameAppCountsOnce() = assertEquals(mapOf("a" to 10L), count(Triple(1, "a", 110), Triple(1, "a", 112), Triple(2, "a", 120)))

    @Test fun saysIt() {
        assertEquals("You were on YouTube for 1 hour 5 minutes today.", ScreenTime.one("YouTube", 65 * min + 30_000, "today"))
        assertEquals("You were on YouTube for less than a minute today.", ScreenTime.one("YouTube", 20_000, "today"))
        assertEquals("You didn't use YouTube yesterday.", ScreenTime.one("YouTube", 0, "yesterday"))
        assertEquals("Your screen time today is 2 hours. The most: Maps 1 hour 30 minutes, Clock 29 minutes.", ScreenTime.all(120 * min, listOf("Maps" to 90 * min, "Clock" to 29 * min, "Files" to 5_000L), "today"))
        assertEquals("I see no screen time yesterday.", ScreenTime.all(0, emptyList(), "yesterday"))
    }
}
