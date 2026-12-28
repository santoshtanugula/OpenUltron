package com.ultron.phone

import android.os.Build
import androidx.annotation.RequiresApi
import java.io.ByteArrayOutputStream
import java.util.Base64
import java.util.zip.Deflater
import java.util.zip.Inflater

/**
 * A task as a link (docs/task.html): the steps themselves, after the #, so no server ever sees them.
 * Whoever sends one is a stranger until you say otherwise: everything in it is checked here, and shown
 * before it is kept. Plain functions with no Android in them, so HandedTest checks them on any PC.
 */
@RequiresApi(Build.VERSION_CODES.O) // Pilot itself needs Android 11
object Handed {
    const val PAGE = "https://codewithnitish01.github.io/OpenUltron/task.html"
    private const val VERSION = "1"
    private const val LONGEST = 16_000 // characters in a link
    private const val INFLATED = 60_000
    private const val FIELD = '\u001f'
    private const val STEP = '\u001e'
    private val CMDS = setOf("open", "click", "type", "press")
    private val PKG = Regex("""[A-Za-z][\w]*(\.[A-Za-z][\w]*)+""")

    class Task(val name: String, val steps: List<Act>)

    /** Someone else's words, safe to show: no invisible or right-to-left characters that make a line read as another. */
    fun clean(s: String, longest: Int = 200) = s.replace(Regex("""[\p{Cc}\p{Cf}&&[^\n\u200c\u200d]]"""), "").trim().take(longest)

    /** apps = each package's name, for a phone that doesn't have it. own = the steps whose text they write themselves. */
    fun pack(name: String, steps: List<Act>, apps: Map<String, String>, own: Set<Int>): String {
        val rows = listOf(listOf(VERSION, name)) + steps.mapIndexed { i, a ->
            listOf(a.cmd, a.pkg, a.label, a.code, if (i in own) "" else a.text, a.on?.let { if (it) "1" else "0" } ?: "", a.title, a.near, if (i in own) "1" else "", apps[a.pkg] ?: "")
        }
        val bytes = rows.joinToString("$STEP") { r -> r.joinToString("$FIELD") { it.replace(FIELD, ' ').replace(STEP, ' ') } }.toByteArray()
        val zip = Deflater(9, true).apply { setInput(bytes); finish() }
        val out = ByteArrayOutputStream()
        val part = ByteArray(1024)
        while (!zip.finished()) out.write(part, 0, zip.deflate(part))
        zip.end()
        return Base64.getUrlEncoder().withoutPadding().encodeToString(out.toByteArray())
    }

    /** The task in a link, and the names it gives its apps. Throws, saying why, for one that Ultron won't take. */
    fun unpack(link: String): Pair<Task, Map<String, String>> {
        val rows = try { inflate(link).split(STEP).map { it.split(FIELD) } } catch (_: Exception) { no("This link is damaged. Ask for it again.") }
        if (rows[0][0] != VERSION) no(if (rows[0][0].toIntOrNull() == null) "This link is damaged. Ask for it again." else "This task needs a newer Ultron. Please update.")
        val name = clean(rows[0].getOrElse(1) { "" }, 60).replace('\n', ' ')
        val apps = HashMap<String, String>()
        val steps = rows.drop(1).map { r ->
            if (r.size < 10 || r[0] !in CMDS || !PKG.matches(r[1])) no("This link is damaged. Ask for it again.")
            apps[r[1]] = clean(r[9], 40)
            val label = clean(r[2])
            val title = clean(r[6])
            Act(r[0], r[1], label, clean(r[3]), clean(r[4], 1_000), when (r[5]) { "1" -> true; "0" -> false; else -> null },
                // You see the title and Ultron looks for the label, so they have to say the same.
                title.takeIf { label.startsWith(it) } ?: "", clean(r[7]), given = true, own = r[0] == "type" && r[8] == "1")
        }
        if (name.isEmpty() || steps.isEmpty() || steps.size > Lessons.STEPS || steps.any { (it.cmd == "click" && !Lessons.findable(it)) || (it.cmd == "press" && it.text !in setOf("back", "enter")) }) no("This link is damaged. Ask for it again.")
        steps.forEach { a -> refused(a, apps[a.pkg] ?: "")?.let(::no) }
        return Task(name, steps) to apps
    }

    private fun no(why: String): Nothing = throw IllegalArgumentException(why)

    private fun inflate(link: String): String {
        require(link.length in 1..LONGEST)
        val zip = Inflater(true).apply { setInput(Base64.getUrlDecoder().decode(link)) }
        val out = ByteArrayOutputStream()
        val part = ByteArray(4096)
        try {
            while (!zip.finished()) {
                val n = zip.inflate(part)
                require(n > 0 && out.size() + n <= INFLATED)
                out.write(part, 0, n)
            }
        } finally { zip.end() }
        return out.toString("UTF-8")
    }

    // What a scammer on the phone talks people into: letting someone else see or steer the phone, or take over an account.
    // ponytail: English, and the names apps give their controls. In other languages every switch in Settings still asks (PilotService).
    private val TRAP = Regex(
        """accessibility|unknown (apps|sources)|install unknown|developer options|build number|usb debugging|wireless debugging|oem unlock|device admin|""" +
            """play protect|harmful apps|(draw|display|appear) (over|on top)|over other apps|notification access|call forwarding|forward calls|""" +
            """link(ed)? (a )?devices?|link with phone number|screen lock|fingerprint|face unlock|two.?(step|factor)|security key|recovery|\bvpn\b|proxy|private dns|""" +
            """certificate|factory reset|erase all|share screen|screen shar|remote control|find my device|sim lock""",
        RegexOption.IGNORE_CASE,
    )
    private val REMOTE = Regex("""anydesk|teamviewer|quicksupport|rustdesk|airdroid|airmirror|vysor|remotedesktop|splashtop|zoho\.?assist|ultraviewer|inkwire|logmein""", RegexOption.IGNORE_CASE)
    private val DIAL_CODE = Regex("""^\s*[*#]+[\d*#]+\s*$""")

    /** A tap that a task from someone else never gets, by the words on the button now. */
    fun trap(vararg words: String) = words.any { TRAP.containsMatchIn(it.replace('_', ' ')) }

    /** Why a step isn't taken from someone else, or null. */
    fun refused(a: Act, app: String): String? = when {
        PilotRules.blocked(a.pkg, app) -> "This task goes into a money, password or permission app. Ultron never does that, so it can't be kept."
        REMOTE.containsMatchIn(a.pkg) || REMOTE.containsMatchIn(app.replace(" ", "")) -> "This task opens an app that lets someone else control your phone. Scammers ask for that, so it can't be kept."
        trap(a.label, a.code, a.near) -> "This task changes how your phone is protected (“${Lessons.name(a)}”). Scammers ask for that, so it can't be kept."
        a.cmd == "type" && DIAL_CODE.matches(a.text) -> "This task dials a hidden phone code. Scammers use those to redirect calls, so it can't be kept."
        a.cmd == "type" && (if (a.own) PilotRules.secretField(a.label, a.code) else Lessons.secret(a.label, a.code, a.text)) -> "This task types a password, a code or a card number, so it can't be kept."
        else -> null
    }

    private val ADDRESS = Regex("""(https?://|www\.)\S+|\b[\w-]+\.(com|net|org|info|xyz|top|site|online|app|link|click|in|co|io|me|ly|cc|ru|shop|live)\b(/\S*)?""", RegexOption.IGNORE_CASE)

    /** What to know about a step before you keep it: "asks", "address" or "". */
    fun note(a: Act): String = when {
        a.cmd == "type" && ADDRESS.containsMatchIn(a.text) -> "address"
        a.cmd == "click" && PilotRules.risky(a.label, a.code) -> "asks"
        a.cmd == "press" && a.text == "enter" -> "asks"
        settings(a.pkg) && a.on != null -> "asks"
        else -> ""
    }

    fun settings(pkg: String) = pkg.contains("settings", ignoreCase = true) || pkg.contains("systemui") || pkg.contains("securitycenter")
}
