package com.ultron.phone

import android.animation.ObjectAnimator
import android.animation.PropertyValuesHolder
import android.animation.ValueAnimator
import android.app.Activity
import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.widget.TextView
import androidx.core.content.ContextCompat

/**
 * "Ultron is calling you", also over the lock screen. Answering a locked phone asks for your
 * finger or PIN first: behind this screen are your chats and settings.
 */
class RingActivity : Activity() {
    private val rings by lazy { Rings(this) }
    private val keys get() = getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
    private var about = ""
    private val over = object : BroadcastReceiver() { override fun onReceive(c: Context, i: Intent) = finish() }

    override fun onCreate(saved: Bundle?) {
        super.onCreate(saved)
        if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true) }
        else @Suppress("DEPRECATION") window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        window.decorView.setBackgroundColor(0xFF050102.toInt())
        @Suppress("DEPRECATION") window.run { statusBarColor = 0xFF050102.toInt(); navigationBarColor = 0xFF050102.toInt() }
        setContentView(R.layout.activity_ring)
        findViewById<View>(R.id.ring_answer).setOnClickListener { answer() }
        findViewById<View>(R.id.ring_decline).setOnClickListener { rings.quiet(); finish() }
        findViewById<View>(R.id.ring_later).setOnClickListener {
            rings.quiet()
            rings.add(System.currentTimeMillis() + 10 * 60_000L, 0, about)
            finish()
        }
        ObjectAnimator.ofPropertyValuesHolder(findViewById<View>(R.id.ring_orb), PropertyValuesHolder.ofFloat(View.SCALE_X, 1f, 1.1f), PropertyValuesHolder.ofFloat(View.SCALE_Y, 1f, 1.1f))
            .apply { duration = 900; repeatCount = ValueAnimator.INFINITE; repeatMode = ValueAnimator.REVERSE }.start()
        ContextCompat.registerReceiver(this, over, IntentFilter(Rings.OVER), ContextCompat.RECEIVER_NOT_EXPORTED)
        show(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        show(intent)
    }

    private fun show(i: Intent) {
        about = i.getStringExtra("about") ?: ""
        findViewById<TextView>(R.id.ring_about).text = if (about.isEmpty() || keys.isKeyguardLocked) "is calling you" else "is calling you $about" // others can read a locked phone
        if (i.getBooleanExtra("answer", false)) answer()
        else if (!Rings.ringing) finish() // over while the screen was starting
    }

    private fun answer() {
        rings.quietButStay()
        if (Build.VERSION.SDK_INT < 26 || !keys.isKeyguardLocked) return talk()
        keys.requestDismissKeyguard(this, object : KeyguardManager.KeyguardDismissCallback() {
            override fun onDismissSucceeded() = talk()
            override fun onDismissCancelled() { rings.missed(Ring(0, 0, 0, about)); finish() }
            override fun onDismissError() = talk() // Android then asks by itself
        })
    }

    private fun talk() {
        startActivity(Intent(this, MainActivity::class.java).setAction(ANSWERED).putExtra("about", about).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP))
        finish()
    }

    override fun onDestroy() {
        unregisterReceiver(over)
        super.onDestroy()
    }

    companion object { const val ANSWERED = "com.ultron.phone.RING_ANSWERED" }
}
