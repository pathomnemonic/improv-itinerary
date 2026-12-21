package com.improvitinerary.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.os.Build
import android.os.SystemClock
import android.widget.RemoteViews
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

/**
 * LiveActivityBridge: the Android ongoing notification for the
 * leave-by countdown (src/services/live-activity-bridge.ts).
 *
 * This is a live surface, not a scheduled reminder: it uses an
 * ongoing notification with a Chronometer counting down, posted
 * and cancelled through this app-local plugin, never through the
 * local notifications plugin.
 *
 * BUILD NOTE (Dec 21, 2026): this file has NOT been compiled.
 */
@CapacitorPlugin(name = "LiveActivityBridge")
class LiveActivityBridgePlugin : Plugin() {

    private val channelId = "improv_leave_countdown"
    private val notificationId = 9001

    override fun load() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                channelId,
                "Leave countdown",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Shows a countdown when it is time to leave for your next stop."
                setShowBadge(false)
            }
            val manager = context.getSystemService(NotificationManager::class.java)
            manager?.createNotificationChannel(channel)
        }
    }

    @PluginMethod
    fun start(call: PluginCall) {
        postNotification(call)
    }

    @PluginMethod
    fun update(call: PluginCall) {
        postNotification(call)
    }

    @PluginMethod
    fun end(call: PluginCall) {
        val manager = context.getSystemService(NotificationManager::class.java)
        manager?.cancel(notificationId)
        call.resolve()
    }

    private fun postNotification(call: PluginCall) {
        val title = call.getString("title") ?: ""
        val targetUtc = call.getString("targetUtc") ?: ""

        val targetMs = try {
            val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US)
            sdf.timeZone = TimeZone.getTimeZone("UTC")
            sdf.parse(targetUtc)?.time ?: 0L
        } catch (e: Exception) {
            try {
                val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
                sdf.timeZone = TimeZone.getTimeZone("UTC")
                sdf.parse(targetUtc)?.time ?: 0L
            } catch (e2: Exception) {
                0L
            }
        }

        if (targetMs <= 0L) {
            val result = JSObject()
            result.put("running", false)
            call.resolve(result)
            return
        }

        val open = Intent(context, MainActivity::class.java)
        val pending = PendingIntent.getActivity(
            context, 0, open,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        // Chronometer counts down: set base to elapsedRealtime + remaining ms.
        val remaining = targetMs - System.currentTimeMillis()
        val base = SystemClock.elapsedRealtime() + remaining

        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(context, channelId)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(context)
        }

        builder.setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentTitle(title)
            .setContentIntent(pending)
            .setOngoing(true)
            .setUsesChronometer(true)
            .setChronometerCountDown(true)
            .setWhen(targetMs)
            .setShowWhen(true)

        val manager = context.getSystemService(NotificationManager::class.java)
        manager?.notify(notificationId, builder.build())

        val result = JSObject()
        result.put("running", true)
        call.resolve(result)
    }
}
