package com.improvitinerary.wear

import android.app.Activity
import android.os.Bundle
import androidx.wear.tiles.TileService

/**
 * The Tile's "Got it" trampoline.
 *
 * A Tile clickable cannot run app code (a LoadAction only reloads
 * the tile), so the Leave face's "Got it" button launches this
 * no-display activity instead: it writes the frame's dismissal to
 * GotItStore, asks the system for a tile update so the face
 * re-renders without the button, and finishes. Nothing is sent to
 * the phone; the dismissal is local to the watch, as specced.
 *
 * Settlement addition (slice 3), mirroring the delivery's own
 * DialActivity trampoline for the Help face's Call button.
 */
class GotItActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val frameFromUtc = intent?.getStringExtra(EXTRA_FRAME_FROM_UTC)
        if (!frameFromUtc.isNullOrEmpty()) {
            GotItStore.dismiss(this, frameFromUtc)
            try {
                TileService.getUpdater(this)
                    .requestUpdate(ImprovTileService::class.java)
            } catch (_: Exception) {
                // Best effort: the dismissal is stored either way, and
                // the tile re-renders at the next frame boundary.
            }
        }
        finish()
    }

    companion object {
        const val EXTRA_FRAME_FROM_UTC = "frame_from_utc"
    }
}
