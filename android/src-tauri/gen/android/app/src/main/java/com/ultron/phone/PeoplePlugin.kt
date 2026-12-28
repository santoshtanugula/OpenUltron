package com.ultron.phone

import android.Manifest
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.provider.ContactsContract.CommonDataKinds.Phone
import android.telephony.PhoneNumberUtils
import app.tauri.PermissionState
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.Permission
import app.tauri.annotation.PermissionCallback
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.util.concurrent.Executors

@InvokeArg
class PeopleArgs {
    var name: String = ""
    var number: String = ""
    var text: String = ""
}

/**
 * Calls and texts by name, for frontend/src/lib/people.ts, which asks you before it calls.
 * Contacts and calling are each asked for the first time they are needed. Contacts never leave the phone.
 */
@TauriPlugin(
    permissions = [
        Permission(strings = [Manifest.permission.READ_CONTACTS], alias = "contacts"),
        Permission(strings = [Manifest.permission.CALL_PHONE], alias = "call"),
    ]
)
class PeoplePlugin(private val activity: Activity) : Plugin(activity) {
    private val work = Executors.newSingleThreadExecutor()

    /** state: off (contacts not allowed), ready. With ready: everyone the phone's own contact search finds for that name. */
    @Command
    fun find(invoke: Invoke) {
        if (getPermissionState("contacts") != PermissionState.GRANTED) requestPermissionForAlias("contacts", invoke, "contactsAnswered")
        else search(invoke)
    }

    @PermissionCallback
    private fun contactsAnswered(invoke: Invoke) {
        if (getPermissionState("contacts") == PermissionState.GRANTED) search(invoke)
        else invoke.resolve(JSObject().apply { put("state", "off"); put("people", JSArray()) })
    }

    private fun search(invoke: Invoke) = work.execute {
        val people = JSArray()
        val name = invoke.parseArgs(PeopleArgs::class.java).name.trim()
        try {
            val seen = mutableSetOf<String>()
            if (name.isNotEmpty()) activity.contentResolver.query(
                Uri.withAppendedPath(Phone.CONTENT_FILTER_URI, Uri.encode(name)),
                arrayOf(Phone.DISPLAY_NAME, Phone.NUMBER, Phone.TYPE, Phone.IS_SUPER_PRIMARY), null, null, null,
            )?.use { c ->
                while (c.moveToNext() && people.length() < 40) {
                    val who = c.getString(0) ?: continue
                    val number = PhoneNumberUtils.stripSeparators(c.getString(1) ?: continue)
                    // The same number from two accounts, one with the country code.
                    if (number.isEmpty() || !seen.add("$who/${number.takeLast(9)}")) continue
                    val kind = when (c.getInt(2)) { Phone.TYPE_MOBILE -> "mobile"; Phone.TYPE_HOME -> "home"; Phone.TYPE_WORK, Phone.TYPE_WORK_MOBILE -> "work"; else -> "" }
                    people.put(JSObject().apply { put("name", who); put("number", number); put("kind", kind); put("main", c.getInt(3) != 0) })
                }
            }
            invoke.resolve(JSObject().apply { put("state", "ready"); put("people", people) })
        } catch (e: Exception) {
            invoke.reject("contacts: ${e.message}")
        }
    }

    /** After your yes. Without the permission the dialer opens with the number, and you press call. */
    @Command
    fun call(invoke: Invoke) {
        if (getPermissionState("call") != PermissionState.GRANTED) requestPermissionForAlias("call", invoke, "callAnswered")
        else dial(invoke)
    }

    @PermissionCallback
    private fun callAnswered(invoke: Invoke) = dial(invoke)

    private fun dial(invoke: Invoke) {
        val may = getPermissionState("call") == PermissionState.GRANTED
        open(invoke, Intent(if (may) Intent.ACTION_CALL else Intent.ACTION_DIAL, Uri.fromParts("tel", number(invoke), null)), may)
    }

    /** Your messages app, with the words filled in: you press send. */
    @Command
    fun text(invoke: Invoke) =
        open(invoke, Intent(Intent.ACTION_SENDTO, Uri.fromParts("smsto", number(invoke), null)).putExtra("sms_body", invoke.parseArgs(PeopleArgs::class.java).text), false)

    /** Digits only: a code such as *21# would change your phone's settings. */
    private fun number(invoke: Invoke) = invoke.parseArgs(PeopleArgs::class.java).number.let { if (Regex("""\+?\d{2,15}""").matches(it)) it else "" }

    private fun open(invoke: Invoke, intent: Intent, dialed: Boolean) {
        if (intent.data?.schemeSpecificPart.isNullOrEmpty()) return invoke.reject("no number")
        try {
            activity.startActivity(intent)
            invoke.resolve(JSObject().apply { put("dialed", dialed) })
        } catch (_: ActivityNotFoundException) {
            invoke.reject("no app")
        }
    }
}
