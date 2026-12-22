package com.improvitinerary.wear

import android.util.Log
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
 * Tile and complication update requests are behind [TileUpdater]
 * so this slice compiles before slice 3 lands the tile and
 * complication service classes. Slice 3 fills in the real calls.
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
 * Seam for tile and complication updates. In this slice (slice 2)
 * the calls are no-ops because slice 3's ImprovTileService and
 * ImprovComplicationService do not exist yet. Slice 3 replaces
 * this with real TileService.getUpdater and
 * ComplicationDataSourceUpdateRequester calls.
 */
object TileUpdater {
    fun requestUpdates(@Suppress("UNUSED_PARAMETER") context: android.content.Context) {
        // Slice 3 fills this in with:
        //   TileService.getUpdater(context)
        //       .requestUpdate(ImprovTileService::class.java)
        //   ComplicationDataSourceUpdateRequester.create(context,
        //       ComponentName(context, ImprovComplicationService::class.java))
        //       .requestUpdateAll()
    }
}
