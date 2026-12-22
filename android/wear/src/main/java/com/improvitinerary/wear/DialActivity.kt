package com.improvitinerary.wear

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle

// ---------------------------------------------------------------------------
// DialActivity: a trampoline for the Tile's "Call" button.
//
// A Tile layout element's clickable can only launch an activity, not
// fire an arbitrary intent. This activity reads the dial URI from the
// extras, fires ACTION_DIAL, and finishes immediately.
//
// BUILD NOTE: uncompiled.
// ---------------------------------------------------------------------------

class DialActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val uriString = intent?.getStringExtra("dial_uri")
        if (uriString != null) {
            try {
                val dialIntent = Intent(Intent.ACTION_DIAL, Uri.parse(uriString))
                startActivity(dialIntent)
            } catch (_: Exception) {
                // No dialer available; nothing to do.
            }
        }
        finish()
    }
}
