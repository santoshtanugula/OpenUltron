package com.ultron.phone

import android.app.DownloadManager

/** What Gemma's download is doing, and why it doesn't move. PhoneSetup.tsx has the words. */
object GemmaRules {
    const val QUIET = 30_000L // milliseconds without news before Ultron says so

    /**
     * Android calls a download "pending" both when it is about to start and when it waits for Wi-Fi
     * on mobile data, so the network is asked too. *quiet*: milliseconds since anything changed.
     */
    fun now(status: Int, reason: Int, quiet: Long, online: Boolean, needsWifi: Boolean): Pair<String, String> = when (status) {
        DownloadManager.STATUS_FAILED -> "failed" to if (reason == DownloadManager.ERROR_INSUFFICIENT_SPACE) "space" else ""
        DownloadManager.STATUS_RUNNING -> "loading" to if (quiet > QUIET) "quiet" else ""
        else -> "waiting" to when {
            !online -> "internet"
            needsWifi || (status == DownloadManager.STATUS_PAUSED && reason == DownloadManager.PAUSED_QUEUED_FOR_WIFI) -> "wifi"
            status == DownloadManager.STATUS_PAUSED -> "retry"
            quiet > QUIET -> "phone"
            else -> "start"
        }
    }
}
