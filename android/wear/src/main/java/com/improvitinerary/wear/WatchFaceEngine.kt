package com.improvitinerary.wear

// ---------------------------------------------------------------------------
// WatchFaceEngine: slice 2 consolidation.
//
// The duplicate watchFaceAt implementation that lived here (with its
// own SimpleDateFormat parser) has been removed. The single surviving
// implementation is FaceRenderer.watchFaceAt, which uses
// java.time.Instant.parse. This object now delegates to it so any
// remaining call site compiles, but the Activity has been repointed
// to call FaceRenderer.watchFaceAt directly.
//
// BUILD NOTE: this file has NOT been compiled.
// ---------------------------------------------------------------------------
object WatchFaceEngine {

    /**
     * Delegates to the surviving FaceRenderer.watchFaceAt.
     * Kept as a thin redirect so WatchFaceEngineTest can exercise
     * the same implementation through its existing call site.
     */
    fun faceAt(plan: WatchPlan?, nowMs: Long): WatchFrame? {
        return watchFaceAt(plan, nowMs)
    }
}
