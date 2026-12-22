package com.improvitinerary.wear

import android.content.ComponentName
import android.content.Context
import android.support.wearable.complications.ProviderUpdateRequester
import android.util.Log
import androidx.wear.tiles.TileService
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.WearableListenerService

/**
 * Receives the watch plan, follow state, and haptic words from the
 * phone via the Wear OS Data Layer. Persists the plan and follow
 * state through PlanRepository. Plays haptic words through
 * HapticPlayer.
 *
 * Tile and complication update requests are behind [TileUpdater];
 * slice 3 landed the tile and complication service classes and
 * filled in the real calls below.
 *
 * BUILD NOTE: this file has NOT been compiled.
 */
class PlanDataService : WearableListenerService() {

    companion object {
        private const val TAG = "PlanDataService"
        private const val PLAN_PATH = "/improv/watch-plan"
        private const val FOLLOW_PATH = "/improv/watch-follow"
        private const val HAPTIC_PATH = "/improv/haptic"
    }

    private val repository: PlanRepository
        get() = (application as ImprovWearApp).repository

    override fun onDataChanged(dataEvents: DataEventBuffer) {
        for (event in dataEvents) {
            try {
                when (event.dataItem.uri.path) {
                    PLAN_PATH -> handlePlanEvent(event)
                    FOLLOW_PATH -> handleFollowEvent(event)
                }
            } catch (e: Exception) {
                Log.w(TAG, "Error processing data event", e)
            }
        }
    }

    private fun handlePlanEvent(event: DataEvent) {
        if (event.type == DataEvent.TYPE_CHANGED) {
            val dataMap = DataMapItem.fromDataItem(event.dataItem).dataMap
            val json = dataMap.getString("json") ?: return
            val plan = parseWatchPlan(json)
            // A bad write never replaces a good plan: only version 1
            // plans are accepted.
            if (plan != null && plan.version == 1) {
                repository.savePlan(json)
            }
        } else if (event.type == DataEvent.TYPE_DELETED) {
            repository.clearPlan()
        }
        TileUpdater.requestUpdates(this)
    }

    private fun handleFollowEvent(event: DataEvent) {
        if (event.type == DataEvent.TYPE_CHANGED) {
            val dataMap = DataMapItem.fromDataItem(event.dataItem).dataMap
            val json = dataMap.getString("json") ?: return
            val follow = parseFollow(json)
            if (follow != null) {
                repository.saveFollow(json)
            }
        } else if (event.type == DataEvent.TYPE_DELETED) {
            repository.clearFollow()
        }
        TileUpdater.requestUpdates(this)
    }

    override fun onMessageReceived(messageEvent: MessageEvent) {
        if (messageEvent.path == HAPTIC_PATH) {
            try {
                val name = String(messageEvent.data, Charsets.UTF_8)
                HapticPlayer.play(this, name)
            } catch (e: Exception) {
                Log.w(TAG, "Error playing haptic", e)
            }
        }
    }
}

/**
 * Tile and complication update requests. Filled in slice 3 (a
 * no-op seam in slice 2, when the classes did not exist): after a
 * plan or follow write or delete, ask the system to update the
 * Tile and every active complication, so the wrist surfaces
 * re-render from the fresh store. The complication requester is
 * the legacy support one, matching the legacy
 * ComplicationProviderService that ImprovComplicationService
 * extends (the manifest's SUPPORTED_TYPES meta-data is that
 * API's shape; the slice 2 seam comment named the newer
 * requester, which belongs to the newer data source API the
 * delivered service does not use). Both calls are best
 * effort, in this file's style: a failure is logged and the
 * surfaces still re-render at their next frame boundary.
 */
object TileUpdater {
    fun requestUpdates(context: Context) {
        try {
            TileService.getUpdater(context)
                .requestUpdate(ImprovTileService::class.java)
        } catch (e: Exception) {
            Log.w("PlanDataService", "tile update request failed", e)
        }
        try {
            ProviderUpdateRequester(
                context,
                ComponentName(context, ImprovComplicationService::class.java)
            ).requestUpdateAll()
        } catch (e: Exception) {
            Log.w("PlanDataService", "complication update request failed", e)
        }
    }
}
