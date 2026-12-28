package com.ultron.phone

import java.util.Calendar
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class RingsTest {
    // 2026-12-28 is a Monday.
    private fun at(day: Int, h: Int, m: Int) = Calendar.getInstance().apply { clear(); set(2026, Calendar.DECEMBER, day, h, m) }.timeInMillis
    private fun next(days: Int, now: Long) = RingRules.next(Ring(1, 0, days, "", 7 * 60 + 30), now)

    @Test fun once() = assertNull(next(0, at(28, 6, 0)))

    @Test fun everyDay() {
        assertEquals(at(28, 7, 30), next(127, at(28, 6, 0)))
        assertEquals(at(29, 7, 30), next(127, at(28, 7, 30))) // it is ringing now: the next one is tomorrow
    }

    @Test fun weekdays() {
        val monToFri = 0b0111110
        assertEquals(at(28, 7, 30), next(monToFri, at(25, 8, 0))) // Friday after the call: Monday
        assertEquals(at(29, 7, 30), next(monToFri, at(28, 9, 0)))
        assertEquals(at(27, 7, 30), next(1, at(21, 9, 0))) // Sunday only
    }
}
