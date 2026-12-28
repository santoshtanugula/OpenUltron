package com.ultron.phone

import android.Manifest
import android.app.Activity
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import app.tauri.PermissionState
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.Permission
import app.tauri.annotation.PermissionCallback
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import org.json.JSONArray

@InvokeArg
class RingArgs {
    var at: Long = 0
    var days: Int = 0
    var about: String = ""
}

@InvokeArg
class DropArgs {
    var ids: List<Int> = emptyList()
}

/**
 * Ultron rings you (frontend/src/lib/ring.ts): add, list, drop, and answered, which gives the call you
 * just picked up, once. No phone line is involved: the phone rings by itself, without the internet.
 */
@TauriPlugin(permissions = [Permission(strings = [Manifest.permission.POST_NOTIFICATIONS], alias = "notes")])
class RingPlugin(private val activity: Activity) : Plugin(activity) {
    private val rings = Rings(activity)
    // Not when the app is opened again from the recent apps: Android repeats the old intent then.
    @Volatile private var picked: Intent? = activity.intent?.takeIf { it.action == RingActivity.ANSWERED && it.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0 }

    override fun onNewIntent(intent: Intent) {
        if (intent.action == RingActivity.ANSWERED) picked = intent
    }

    @Command
    fun answered(invoke: Invoke) {
        val i = picked
        picked = null
        if (i != null) activity.intent = Intent(activity, activity.javaClass)
        invoke.resolve(JSObject().apply { if (i != null) put("about", i.getStringExtra("about") ?: "") })
    }

    @Command
    fun add(invoke: Invoke) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notes") != PermissionState.GRANTED) return requestPermissionForAlias("notes", invoke, "asked")
        set(invoke)
    }

    @PermissionCallback
    private fun asked(invoke: Invoke) = if (getPermissionState("notes") == PermissionState.GRANTED) set(invoke) else invoke.reject("notifications")

    private fun set(invoke: Invoke) {
        val a = invoke.parseArgs(RingArgs::class.java)
        if (a.at <= System.currentTimeMillis()) return invoke.reject("past")
        try {
            rings.add(a.at, a.days and 127, a.about.take(100))
        } catch (_: SecurityException) { // Android 12 lets you switch alarms off for an app
            return invoke.reject("alarms")
        }
        // Without this Android shows a strip on top even when the phone is locked.
        val notes = activity.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        invoke.resolve(JSObject().apply { put("full", Build.VERSION.SDK_INT < 34 || notes.canUseFullScreenIntent()) })
    }

    @Command
    fun list(invoke: Invoke) = invoke.resolve(JSObject().apply {
        put("rings", JSONArray(rings.all().sortedBy { it.at }.map { JSObject().apply { put("id", it.id); put("at", it.at); put("days", it.days); put("about", it.about) } }))
    })

    @Command
    fun drop(invoke: Invoke) {
        rings.drop(invoke.parseArgs(DropArgs::class.java).ids)
        invoke.resolve()
    }

    /** Android's own page for ringing over the whole screen. */
    @Command
    fun allow(invoke: Invoke) {
        if (Build.VERSION.SDK_INT >= 34) runCatching { activity.startActivity(Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:${activity.packageName}"))) }
        invoke.resolve()
    }
}
