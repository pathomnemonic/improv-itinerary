package com.improvitinerary.app

import android.app.PendingIntent
import android.content.Intent
import android.os.Build
import android.service.quicksettings.TileService

class QuickActionTileService : TileService() {
    override fun onClick() {
        super.onClick()
        val actionId = QuickActionBridgePlugin.firstActionId
        val plugin = QuickActionBridgePlugin.instance
        if (plugin != null && actionId != null) {
            plugin.deliverAction(actionId)
            return
        }
        // No live listener: the app process is not running, or no
        // action is registered. Settlement repair: as delivered, the
        // tap then did nothing at all, a dead control. The tap now
        // opens the app instead; the web layer registers its actions
        // again at startup. The action id itself is not delivered on
        // a cold start, which stays a recorded platform limit.
        val intent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK
        }
        if (Build.VERSION.SDK_INT >= 34) {
            val pending = PendingIntent.getActivity(
                this, 0, intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            startActivityAndCollapse(pending)
        } else {
            @Suppress("DEPRECATION")
            startActivityAndCollapse(intent)
        }
    }
}
