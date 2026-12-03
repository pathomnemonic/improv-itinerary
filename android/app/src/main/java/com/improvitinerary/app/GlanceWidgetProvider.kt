package com.improvitinerary.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/**
 * Home screen widget (product layer, item 1): today's plan at a
 * glance: trip name, day count, and what is happening or next.
 *
 * Data path: the web layer publishes the glance payload
 * (src/core/glance.ts, version 1) through the widget bridge
 * (src/services/widget-bridge.ts), which writes glance.json into
 * the app's internal files directory via the Capacitor Filesystem
 * Data directory. This provider runs in the app's own process, so
 * it reads that same file directly: no network, no account, no
 * shared external storage.
 *
 * Freshness, honestly: a payload is only ever shown as today's
 * face when the glance's own dateISO is this device's today. The
 * app publishes on open and republishes as data changes during a
 * session (the WidgetBridge plugin rewrites the file and calls
 * requestRefresh below on every publish), and this provider also
 * re-reads on the widget's 30 minute update period. Between
 * publishes the blocks age, so buildViews re-derives which block
 * is running and which is next against the refresh's own clock
 * rather than trusting the publish time's answer. A file that is
 * missing, malformed, from another day, or signed out from under
 * (the app deletes it on sign out) shows the plain "open the app"
 * face rather than inventing or resurrecting a plan.
 *
 * The one clock this file cannot fix is the zone: payload times
 * are trip local, the comparisons here are device local. The app
 * publishes in trip terms, so the dates agree whenever the device
 * has reached the trip; the date gate is the safety net for when
 * they do not.
 */
class GlanceWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        for (id in ids) {
            manager.updateAppWidget(id, buildViews(context))
        }
    }

    companion object {
        /** Nudge every live widget to re-read the payload now.
         *  Called by WidgetBridgePlugin on every publish and
         *  clear from the web layer. */
        fun requestRefresh(context: Context) {
            val intent = Intent(context, GlanceWidgetProvider::class.java).apply {
                action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
                val ids = AppWidgetManager.getInstance(context)
                    .getAppWidgetIds(ComponentName(context, GlanceWidgetProvider::class.java))
                putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
            }
            context.sendBroadcast(intent)
        }

        fun buildViews(context: Context): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.glance_widget)
            val glance = readGlance(context)
            if (glance == null) {
                views.setTextViewText(R.id.glance_trip, "Improv Itinerary")
                views.setTextViewText(R.id.glance_day, "")
                views.setTextViewText(R.id.glance_next, "Open the app to see today")
            } else {
                views.setTextViewText(R.id.glance_trip, glance.optString("tripTitle", "Improv Itinerary"))
                views.setTextViewText(R.id.glance_day, glance.optString("dayLabel", ""))
                views.setTextViewText(R.id.glance_next, blockLine(glance, nowMinutes()))
            }
            val open = Intent(context, MainActivity::class.java)
            val pending = PendingIntent.getActivity(
                context, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.glance_root, pending)
            return views
        }

        /**
         * The face's third line, derived against this refresh's
         * clock: a block the payload called next may have started
         * (it is the running block now) or ended since the publish,
         * and a block it called current may have ended. What
         * survives that re-derivation is shown; when no block
         * survives, the payload's own status line speaks (an empty
         * today, a trip not started, a day not loaded).
         */
        private fun blockLine(glance: JSONObject, nowMin: Int): String {
            var current = glance.optJSONObject("currentBlock")
            var next = glance.optJSONObject("nextBlock")
            if (current != null && !endAfter(current, nowMin)) current = null
            if (next != null && next.optInt("startMin", Int.MAX_VALUE) <= nowMin) {
                if (endAfter(next, nowMin)) current = next
                next = null
            }
            val currentTitle = current?.optString("title", "")
            val nextTitle = next?.optString("title", "")
            val nextTime = next?.optString("timeLabel", "")
            return when {
                !currentTitle.isNullOrEmpty() && !nextTitle.isNullOrEmpty() ->
                    "Now: $currentTitle · Next: $nextTitle at $nextTime"
                !currentTitle.isNullOrEmpty() -> "Now: $currentTitle"
                !nextTitle.isNullOrEmpty() -> "Next: $nextTitle at $nextTime"
                else -> glance.optString("statusLine", "Nothing timed left today")
            }
        }

        /** True while the block is still running at nowMin: no
         *  stored end, or an end still ahead. */
        private fun endAfter(block: JSONObject, nowMin: Int): Boolean {
            if (!block.has("endMin") || block.isNull("endMin")) return true
            return block.optInt("endMin", 0) > nowMin
        }

        private fun nowMinutes(): Int {
            val cal = Calendar.getInstance()
            return cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)
        }

        private fun todayISO(): String {
            return SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
        }

        private fun readGlance(context: Context): JSONObject? {
            return try {
                val file = File(context.filesDir, "glance.json")
                if (!file.exists()) return null
                val payload = JSONObject(file.readText())
                if (payload.optInt("version", 0) != 1) return null
                val glance = payload.optJSONObject("glance") ?: return null
                // The date gate: the glance describes its own
                // date, and only that date's face may be shown.
                if (glance.optString("dateISO", "") != todayISO()) return null
                glance
            } catch (e: Exception) {
                null
            }
        }
    }
}
