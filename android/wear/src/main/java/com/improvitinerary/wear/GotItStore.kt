package com.improvitinerary.wear

import android.content.Context

/**
 * The "Got it" dismissal store for the Leave face.
 *
 * A boolean in the same SharedPreferences file PlanRepository uses
 * (improv_wear_prefs), keyed by the frame's window start
 * ("got_it_" + frame.fromUtc): the spec's local dismissal, written
 * when the traveler taps "Got it" on the Tile (via GotItActivity)
 * or in the launcher activity, read when the Tile or the activity
 * renders that frame. It is never sent to the phone; the frame
 * advances on its own when its window ends, and a new frame starts
 * with a fresh key, so no clearing is needed.
 *
 * Settlement addition (slice 3): the delivery's hand back named
 * this wiring as the piece it could not carry; FaceRenderer already
 * takes the dismissal as its gotItDismissed input.
 *
 * Slice 9: added clearDismissal for mis-tap recovery. When more
 * than 5 minutes remain to the target, the tile clears the
 * dismissal so the button returns.
 */
object GotItStore {

    private const val PREFS_NAME = "improv_wear_prefs"
    private const val KEY_PREFIX = "got_it_"

    fun isDismissed(context: Context, frameFromUtc: String): Boolean {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getBoolean(KEY_PREFIX + frameFromUtc, false)
    }

    fun dismiss(context: Context, frameFromUtc: String) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_PREFIX + frameFromUtc, true)
            .apply()
    }

    /**
     * Slice 9: clear a dismissal for mis-tap recovery. Called by the
     * Tile when more than 5 minutes remain to the target, so the
     * "Got it" button and warning return.
     */
    fun clearDismissal(context: Context, frameFromUtc: String) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .remove(KEY_PREFIX + frameFromUtc)
            .apply()
    }
}
