package com.ultron.phone

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class HandedTest {
    private val set = "com.android.settings"
    private val tube = "com.example.tube"
    private val task = listOf(
        Act("open", tube),
        Act("click", tube, "Search", "search_button", near = "9:00 AM\n2"),
        Act("type", tube, "Search", "box", "पुराने गाने 🎵"),
        Act("press", tube, text = "enter"),
        Act("click", tube, "Loop, off", "loop", on = true, title = "Loop"),
    )
    private fun link(steps: List<Act>, name: String = "Old songs", own: Set<Int> = emptySet(), apps: Map<String, String> = mapOf(tube to "Tube")) = Handed.pack(name, steps, apps, own)
    private fun refuses(steps: List<Act>, say: String, own: Set<Int> = emptySet(), apps: Map<String, String> = emptyMap()) = refuses(link(steps, own = own, apps = apps), say)
    private fun refuses(link: String, say: String) {
        try { Handed.unpack(link) } catch (e: IllegalArgumentException) { return assertTrue("${e.message}", e.message!!.contains(say)) }
        fail("kept: $say")
    }

    @Test fun arrivesAsItWasSent() {
        val (got, apps) = Handed.unpack(link(task))
        assertEquals("Old songs", got.name)
        assertEquals(task.map { it.copy(given = true) }, got.steps)
        assertEquals("Tube", apps[tube])
        assertTrue(Regex("[A-Za-z0-9_-]+").matches(link(task))) // nothing a chat app would break
    }

    @Test fun yourOwnWordsStayWithYou() {
        val (got, _) = Handed.unpack(link(task, own = setOf(2)))
        assertEquals("", got.steps[2].text)
        assertTrue(got.steps[2].own)
        assertFalse(got.steps[1].own)
    }

    @Test fun refusesWhatScammersAskFor() {
        val open = Act("open", set)
        for (label in listOf("Accessibility", "Install unknown apps", "USB debugging", "Link a device", "Linked devices", "Call forwarding", "Display over other apps", "Two-step verification", "Scan apps with Play Protect"))
            refuses(listOf(open, Act("click", set, label)), "how your phone is protected")
        refuses(listOf(open, Act("click", set, "", "accessibility_settings")), "how your phone is protected")
        refuses(listOf(Act("open", "com.anydesk.anydeskandroid")), "control your phone")
        refuses(listOf(Act("open", "com.example.help")), "control your phone", apps = mapOf("com.example.help" to "Team Viewer"))
        refuses(listOf(Act("open", "com.phonepe.app")), "money")
        refuses(listOf(Act("open", "com.android.dialer"), Act("type", "com.android.dialer", "Number", "digits", "*21*9812345678#")), "hidden phone code")
        refuses(listOf(Act("type", tube, "Password", "pass", "hello")), "password")
        refuses(listOf(Act("type", tube, "Enter OTP", "otp")), "password", own = setOf(0))
        refuses(listOf(Act("type", tube, "Note", "note", "4111 1111 1111 1111")), "card number")
    }

    @Test fun showsWhatItWillTap() {
        // A title that isn't what the label says would show one thing and tap another.
        val step = Handed.unpack(link(listOf(Act("click", tube, "Subscribe", "x", title = "Dark theme")))).first.steps[0]
        assertEquals("Subscribe", Lessons.name(step))
        assertEquals("x", Lessons.name(Handed.unpack(link(listOf(Act("click", tube, "", "x", title = "Dark theme")))).first.steps[0]))
        assertEquals("ab c", Handed.clean(" a\u202Eb\u200B c\u0007 "))
    }

    @Test fun saysWhatToWatch() {
        assertEquals("asks", Handed.note(Act("click", tube, "Send")))
        assertEquals("asks", Handed.note(Act("click", set, "Bold text", on = true)))
        assertEquals("address", Handed.note(Act("type", tube, "Search", text = "win-prize.xyz/free")))
        assertEquals("", Handed.note(Act("type", tube, "Search", text = "old songs, part 2.5")))
        assertEquals("", Handed.note(Act("click", tube, "Search")))
    }

    @Test fun damagedLinks() {
        for (bad in listOf("", "x", "%%%", link(task).dropLast(9), link(task).drop(3), "A".repeat(20_000))) refuses(bad, "damaged")
        refuses(link(emptyList()), "damaged")
        refuses(link(List(61) { task[1] }), "damaged")
        refuses(link(listOf(Act("press", tube, text = "home"))), "damaged")
        refuses(link(listOf(Act("shell", tube, "x"))), "damaged")
        refuses(link(listOf(Act("open", "not a package"))), "damaged")
        refuses(link(listOf(Act("type", tube, "Note", text = "a".repeat(5_000_000)))), "damaged") // small to send, huge to open
    }

    @Test fun trapsByTheWordsOnTheButton() {
        assertTrue(Handed.trap("", "accessibility_settings_row"))
        assertFalse(Handed.trap("Bold text", "switch_widget"))
        assertNull(Handed.refused(Act("click", set, "Display size and text"), "Settings"))
        assertNotNull(Handed.refused(Act("click", set, "Developer options"), "Settings"))
    }
}
