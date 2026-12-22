package com.improvitinerary.wear

import android.app.Activity
import android.content.Context
import android.os.Bundle
import androidx.wear.tiles.TileService

// ---------------------------------------------------------------------------
// HelpTapActivity: slice 11 trampoline for the Tile's "Help" tap.
//
// A Tile clickable cannot run app code (a LoadAction only reloads
// the tile). This no-display activity writes a SharedPreferences
// flag that ImprovTileService.onTileRequest reads to render the
// help layout tile-locally, then requests a tile update and
// finishes. The flag auto-clears after 60 seconds or on the next
// plan change. The Activity's show_help route stays as the
// fallback.
//
// BUILD NOTE: uncompiled.
// ---------------------------------------------------------------------------
class HelpTapActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Write the help flag with the current timestamp.
        val prefs = getSharedPreferences("improv_wear_prefs", Context.MODE_PRIVATE)
        prefs.edit().putLong("tile_help_requested", System.currentTimeMillis()).apply()

        // Request a tile update so onTileRequest picks up the flag.
        try {
            TileService.getUpdater(this)
                .requestUpdate(ImprovTileService::class.java)
        } catch (_: Exception) {
            // Best effort; fall back to the Activity route if the tile
            // cannot re-render.
        }
        finish()
    }
}
