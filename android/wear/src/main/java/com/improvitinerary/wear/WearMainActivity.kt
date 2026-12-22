package com.improvitinerary.wear

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.wear.compose.material.MaterialTheme
import androidx.wear.compose.material.Text
import com.google.android.gms.wearable.DataClient
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.Wearable

/**
 * Launcher activity for the Wear OS companion. Compose for Wear OS.
 *
 * In this slice the activity renders the face as plain text lines
 * in the panel's settled strings (point 8). The shared FaceRenderer
 * and the designed layouts land in slice 3, which refactors this
 * activity onto them. A live countdown (a coroutine ticking every
 * second while foregrounded) is part of slice 3's surface work,
 * not this slice's.
 *
 * BUILD NOTE: this file has NOT been compiled.
 */
class WearMainActivity : ComponentActivity(), DataClient.OnDataChangedListener {

    private val repository: PlanRepository
        get() = (application as ImprovWearApp).repository

    private var plan by mutableStateOf<WatchPlan?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        plan = repository.readPlan()
        setContent {
            WearFaceScreen(plan)
        }
    }

    override fun onResume() {
        super.onResume()
        plan = repository.readPlan()
        Wearable.getDataClient(this).addListener(this)
    }

    override fun onPause() {
        Wearable.getDataClient(this).removeListener(this)
        super.onPause()
    }

    override fun onDataChanged(dataEvents: DataEventBuffer) {
        // Re-read plan from repository after the service has
        // processed the data event.
        plan = repository.readPlan()
    }
}

@Composable
fun WearFaceScreen(plan: WatchPlan?) {
    val nowMs = System.currentTimeMillis()
    val frame = WatchFaceEngine.faceAt(plan, nowMs)

    MaterialTheme {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(16.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            if (frame != null) {
                // Live frame: show phase and block info as plain text.
                val headline = when (frame.phase) {
                    "leave" -> "Time to leave"
                    "now" -> frame.current?.title ?: "Now"
                    "between", "before" -> frame.next?.title ?: "Free"
                    "done" -> "Nothing left today"
                    else -> ""
                }
                Text(
                    text = headline,
                    style = MaterialTheme.typography.title2,
                    textAlign = TextAlign.Center,
                )
                if (frame.current != null && frame.phase == "now") {
                    Text(
                        text = frame.current.timeLabel,
                        style = MaterialTheme.typography.body1,
                        textAlign = TextAlign.Center,
                    )
                }
                if (frame.next != null && frame.phase != "done") {
                    Text(
                        text = "Then: ${frame.next.title}",
                        style = MaterialTheme.typography.body2,
                        textAlign = TextAlign.Center,
                    )
                }
            } else {
                // Placeholder face.
                val tripTitle = plan?.tripTitle
                if (!tripTitle.isNullOrBlank()) {
                    Text(
                        text = tripTitle,
                        style = MaterialTheme.typography.title3,
                        textAlign = TextAlign.Center,
                    )
                }
                Text(
                    text = "Open Improv Itinerary on your phone",
                    style = MaterialTheme.typography.body1,
                    textAlign = TextAlign.Center,
                )
            }
        }
    }
}
