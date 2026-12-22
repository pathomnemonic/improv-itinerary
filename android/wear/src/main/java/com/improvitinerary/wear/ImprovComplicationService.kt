package com.improvitinerary.wear

import android.support.wearable.complications.ComplicationData
import android.support.wearable.complications.ComplicationManager
import android.support.wearable.complications.ComplicationProviderService
import java.time.Instant

// ---------------------------------------------------------------------------
// ImprovComplicationService: the complication provider.
//
// BUILD NOTE: uncompiled. Written against the Wearable Support Library
// ComplicationProviderService API. The compile proof is the Codemagic
// workflow.
//
// Provides SHORT_TEXT, LONG_TEXT, and RANGED_VALUE complications.
// The legacy ComplicationProviderService API (com.google.android.support:
// wearable:2.9.0) does not support timeline entries: each complication
// type carries a single ComplicationData, updated only when the system
// calls onComplicationUpdate or when PlanDataService requests an update
// via ProviderUpdateRequester.requestUpdateAll. The SHORT_TEXT and
// LONG_TEXT types use TimeDifference with the frame's targetUtc so their
// countdown text ticks live on any Wear OS 3+ watch face without app
// code running. The RANGED_VALUE ring is a static float between pushes
// (Finding 17, accepted in this build; the migration to the newer
// data source API that supports timeline entries is deferred to D124-4).
// ---------------------------------------------------------------------------

class ImprovComplicationService : ComplicationProviderService() {

    override fun onComplicationUpdate(
        complicationId: Int,
        type: Int,
        manager: ComplicationManager,
    ) {
        val plan = loadPlan()
        val nowMs = System.currentTimeMillis()
        // Slice 2: repointed to the surviving FaceRenderer.watchFaceAt.
        val frame = if (plan != null) watchFaceAt(plan, nowMs) else null

        val data: ComplicationData? = when (type) {
            ComplicationData.TYPE_SHORT_TEXT ->
                ComplicationDataFactory.buildShortText(this, frame, plan)
            ComplicationData.TYPE_LONG_TEXT ->
                ComplicationDataFactory.buildLongText(this, frame, plan)
            ComplicationData.TYPE_RANGED_VALUE ->
                ComplicationDataFactory.buildRangedValue(this, frame, plan, nowMs)
            else -> null
        }

        if (data != null) {
            manager.updateComplicationData(complicationId, data)
        }
    }

    private fun loadPlan(): WatchPlan? {
        return try {
            // The landed PlanRepository (slice 2): shared through
            // ImprovWearApp, readPlan() parses. (Settlement repair:
            // as delivered this called a getInstance/getPlan pair
            // that does not exist.)
            (application as ImprovWearApp).repository.readPlan()
        } catch (_: Exception) {
            null
        }
    }
}
