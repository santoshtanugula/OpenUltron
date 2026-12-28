package com.ultron.phone

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.util.concurrent.Executors
import org.json.JSONArray
import org.json.JSONObject

@InvokeArg
class RouteArgs {
    var url: String = ""
    var key: String = ""
    var body: String = ""
}

@InvokeArg
class FlyArgs {
    var request: String = ""
    var routes: Array<RouteArgs> = emptyArray()
}

@InvokeArg
class LessonArgs {
    var name: String = ""
}

@InvokeArg
class SendArgs {
    var name: String = ""
    var own: List<Int> = emptyList() // the steps whose text the other one writes
}

@InvokeArg
class KeepArgs {
    var name: String = ""
    var texts: List<String> = emptyList() // what you wrote, in the order of the steps that ask for it
}

/** Hands the app's requests to PilotService, which Android runs once the user allows it. */
@TauriPlugin
class PilotPlugin(private val activity: Activity) : Plugin(activity) {
    private val work = Executors.newSingleThreadExecutor()
    private val lessons = LessonStore(activity)

    // A task from a link, until you keep it or not. Not again when the app is reopened from the recent apps.
    @Volatile private var handed: String? = activity.intent?.takeIf { it.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0 }?.let(::task)
    @Volatile private var offered: Handed.Task? = null

    private fun task(i: Intent) = i.data?.takeIf { i.action == Intent.ACTION_VIEW && it.scheme == "ultron" && it.host == "task" }?.path?.trim('/')

    override fun onNewIntent(intent: Intent) {
        task(intent)?.let { handed = it }
    }

    @Command
    fun state(invoke: Invoke) = invoke.resolve(JSObject().apply {
        put("state", if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) "old" else if (PilotService.on == null) "off" else "ready")
    })

    /** Android's own Accessibility page: only the user can switch Pilot on there. */
    @Command
    fun allow(invoke: Invoke) {
        activity.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
        invoke.resolve()
    }

    @Command
    fun fly(invoke: Invoke) {
        val args = invoke.parseArgs(FlyArgs::class.java)
        val service = PilotService.on ?: return invoke.reject("off")
        val routes = args.routes.filter { val u = Uri.parse(it.url); u.scheme == "https" && u.authority in CLOUDS && u.path?.endsWith("/chat/completions") == true }
            .map { PilotRoute(it.url, it.key, JSONObject(it.body)) }
        if (routes.isEmpty() || args.request.isBlank()) return invoke.reject("no AI")
        work.execute { invoke.resolve(JSObject().apply { put("said", service.fly(args.request, routes)) }) }
    }

    /** Watches you do a task once and keeps it under [LessonArgs.name]. No AI sees any of it. */
    @Command
    fun learn(invoke: Invoke) {
        val name = invoke.parseArgs(LessonArgs::class.java).name.trim().take(60)
        val service = PilotService.on ?: return invoke.reject("off")
        if (name.isEmpty()) return invoke.reject("no name")
        work.execute {
            val (steps, said) = service.learn(name)
            val saved = steps.isEmpty() || try { lessons.put(name, steps); true } catch (_: Exception) { false }
            invoke.resolve(JSObject().apply { put("said", if (saved) said else "I couldn't save that. Is the phone's storage full?") })
        }
    }

    /** Does a task you taught again, step by step, without an AI. */
    @Command
    fun replay(invoke: Invoke) {
        val name = invoke.parseArgs(LessonArgs::class.java).name
        val service = PilotService.on ?: return invoke.reject("off")
        val steps = lessons.all()[name] ?: return invoke.reject("not taught")
        work.execute { invoke.resolve(JSObject().apply { put("said", service.replay(name, steps)) }) }
    }

    @Command
    fun lessons(invoke: Invoke) = invoke.resolve(JSObject().apply {
        put("lessons", JSONArray().apply {
            for ((name, steps) in lessons.all()) put(JSONObject().put("name", name).put("given", steps.any { it.given }).put("steps", JSONArray(steps.map { Lessons.say(it, appName(it.pkg)) }))
                // What it types, by step, and whether that is only a search: the rest may be private.
                .put("types", JSONArray(steps.withIndex().filter { it.value.cmd == "type" }.map { (i, a) -> JSONObject().put("step", i).put("search", PilotRules.enterIsSafe(a.label, a.code)) })))
        })
    })

    @Command
    fun unlearn(invoke: Invoke) {
        lessons.remove(invoke.parseArgs(LessonArgs::class.java).name)
        invoke.resolve()
    }

    /** The task as a link, in Android's own share sheet. */
    @Command
    fun send(invoke: Invoke) {
        val a = invoke.parseArgs(SendArgs::class.java)
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return invoke.reject("old")
        val steps = lessons.all()[a.name] ?: return invoke.reject("not taught")
        val own = a.own.filter { steps.getOrNull(it)?.cmd == "type" }.toSet()
        val data = Handed.pack(a.name, steps, steps.associate { it.pkg to appName(it.pkg) }, own)
        try { Handed.unpack(data) } catch (e: IllegalArgumentException) { return invoke.reject(e.message!!.replace("be kept", "be sent")) }
        val text = "“${a.name}”: a task for Ultron on Android. You see every step before it does anything.\n${Handed.PAGE}#$data"
        activity.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null))
        invoke.resolve()
    }

    /** The task in the link you just opened, once: every step, before anything is kept. */
    @Command
    fun handed(invoke: Invoke) {
        val link = handed
        handed = null
        offered = null
        if (link == null) return invoke.resolve(JSObject())
        activity.intent = Intent(activity, activity.javaClass)
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return invoke.resolve(JSObject().apply { put("problem", "Ultron can only do tasks in other apps on Android 11 or newer.") })
        val (task, apps) = try { Handed.unpack(link) } catch (e: IllegalArgumentException) { return invoke.resolve(JSObject().apply { put("problem", e.message) }) }
        offered = task
        // The names on this phone, not the ones in the link: a link can call any app anything.
        val here = task.steps.map { it.pkg }.distinct().associateWith { pkg -> appName(pkg).takeIf { it != pkg } }
        invoke.resolve(JSObject().apply {
            put("name", task.name)
            put("missing", JSONArray(here.filterValues { it == null }.keys.map { "${apps[it].orEmpty().ifEmpty { it }} ($it)" }))
            put("steps", JSONArray(task.steps.mapIndexed { i, a ->
                val app = here[a.pkg] ?: a.pkg
                val before = task.steps.getOrNull(i - 1)?.pkg
                JSONObject().put("say", if (a.own) "Type your own words" else if (a.cmd == "type") "Type \"${a.text}\"" else Lessons.say(a, app) + if (a.cmd != "open" && before != a.pkg) " in $app" else "")
                    .put("note", Handed.note(a)).put("own", a.own).put("into", if (a.own) Lessons.name(a) else "")
            }))
        })
    }

    @Command
    fun keep(invoke: Invoke) {
        val a = invoke.parseArgs(KeepArgs::class.java)
        val task = offered ?: return invoke.reject("no task")
        val name = Handed.clean(a.name, 60).replace('\n', ' ')
        val texts = a.texts.iterator()
        val steps = task.steps.map { if (it.own) it.copy(text = if (texts.hasNext()) texts.next().trim().take(1_000) else "", own = false) else it }
        if (name.isEmpty()) return invoke.reject("Give it a name.")
        if (lessons.all().keys.any { it.equals(name, ignoreCase = true) }) return invoke.reject("You already have a task called that. Give this one another name.")
        if (steps.any { it.cmd == "type" && Lessons.secret(it.label, it.code, it.text) }) return invoke.reject("Ultron never keeps passwords, codes or card numbers.")
        try { lessons.put(name, steps) } catch (_: Exception) { return invoke.reject("I couldn't save that. Is the phone's storage full?") }
        offered = null
        invoke.resolve()
    }

    private fun appName(pkg: String) = try { activity.packageManager.run { getApplicationLabel(getApplicationInfo(pkg, 0)).toString() } } catch (_: Exception) { pkg }

    @Command
    fun halt(invoke: Invoke) {
        PilotService.on?.halt("You stopped me.")
        invoke.resolve()
    }

    private companion object {
        val CLOUDS = setOf("integrate.api.nvidia.com", "openrouter.ai", "generativelanguage.googleapis.com", "api.anthropic.com", "api.openai.com", "api.z.ai")
    }
}
