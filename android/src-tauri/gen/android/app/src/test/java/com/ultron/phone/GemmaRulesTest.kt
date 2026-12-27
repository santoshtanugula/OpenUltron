package com.ultron.phone

import android.app.DownloadManager
import org.junit.Assert.assertEquals
import org.junit.Test

class GemmaRulesTest {
    private fun now(status: Int, reason: Int = 0, quiet: Long = 1_000, online: Boolean = true, needsWifi: Boolean = false) =
        GemmaRules.now(status, reason, quiet, online, needsWifi)

    @Test fun pendingSaysWhatItWaitsFor() {
        val pending = DownloadManager.STATUS_PENDING
        assertEquals("waiting" to "start", now(pending))
        assertEquals("waiting" to "wifi", now(pending, needsWifi = true))
        assertEquals("waiting" to "internet", now(pending, online = false, needsWifi = true))
        assertEquals("waiting" to "phone", now(pending, quiet = 31_000))
    }

    @Test fun pausedIsNotAlwaysForWifi() {
        val paused = DownloadManager.STATUS_PAUSED
        assertEquals("waiting" to "wifi", now(paused, DownloadManager.PAUSED_QUEUED_FOR_WIFI))
        assertEquals("waiting" to "retry", now(paused, DownloadManager.PAUSED_WAITING_TO_RETRY))
        assertEquals("waiting" to "internet", now(paused, DownloadManager.PAUSED_WAITING_FOR_NETWORK, online = false))
    }

    @Test fun runningAndFailed() {
        assertEquals("loading" to "", now(DownloadManager.STATUS_RUNNING))
        assertEquals("loading" to "quiet", now(DownloadManager.STATUS_RUNNING, quiet = 31_000))
        assertEquals("failed" to "space", now(DownloadManager.STATUS_FAILED, DownloadManager.ERROR_INSUFFICIENT_SPACE))
        assertEquals("failed" to "", now(DownloadManager.STATUS_FAILED, DownloadManager.ERROR_HTTP_DATA_ERROR))
    }
}
