package com.improvitinerary.wear

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.animation.PathInterpolator
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Easing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.material.Button
import androidx.wear.compose.material.ButtonDefaults
import androidx.wear.compose.material.MaterialTheme
import androidx.wear.compose.material.Text
import androidx.wear.tiles.TileService
import com.google.android.gms.wearable.DataClient
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.delay

/**
 * The launcher activity: the current watch face, live.
 *
 * Slice 3 finished this activity on FaceRenderer, per the slice 3
 * delivery's own refactor note (the delivery's hand back listed
 * the refactor as the piece it could not carry, because the
 * starting activity was not among its inputs; it is carried here
 * at settlement, following that note):
 *
 * - Every render computes its face through FaceRenderer's
 *   computeFaceState, the same pure function the Tile and the
 *   complications use, so all three surfaces agree.
 * - A coroutine ticks every second while the activity is
 *   foregrounded, recomputing the frame (WatchFaceEngine) and the
 *   count from the current time; the Tile cannot tick, this can.
 * - A long press opens the Help face; the Tile's "Help" tap region
 *   also lands here, through the "show_help" intent extra.
 * - The "Got it" button writes the same GotItStore dismissal the
 *   Tile writes and asks for a tile update, so both surfaces agree.
 * - Face changes fade in simply; the ring animates on the design's
 *   spring curve (a PathInterpolator) when motion is allowed, and
 *   jumps when Reduce Motion is on.
 *
 * The plan is read from PlanRepository, written by
 * PlanDataService; the activity also listens for data changes
 * while resumed, in the slice 2 shape.
 *
 * BUILD NOTE: this file has NOT been compiled. The Gradle build in
 * CI is the proof.
 *
 * Compile fix (build 28 point 3): binds to FaceState's real fields
 * (ringProgress, countdownLabel, placeholderMessage, helpPlace as
 * nullable with safe calls) instead of the nonexistent progress,
 * countdownText, and message fields.
 */
class WearMainActivity : ComponentActivity(), DataClient.OnDataChangedListener {

    private lateinit var repository: PlanRepository

    private var plan by mutableStateOf<WatchPlan?>(null)
    private var nowMs by mutableStateOf(System.currentTimeMillis())
    private var showHelp by mutableStateOf(false)
    private var ticking by mutableStateOf(false)
    private var faceVersion by mutableStateOf(0)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        repository = (application as ImprovWearApp).repository
        plan = repository.readPlan()
        showHelp = intent?.getBooleanExtra(EXTRA_SHOW_HELP, false) == true
        setContent {
            MaterialTheme {
                FaceScreen()
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.getBooleanExtra(EXTRA_SHOW_HELP, false)) {
            showHelp = true
        }
    }

    override fun onResume() {
        super.onResume()
        Wearable.getDataClient(this).addListener(this)
        plan = repository.readPlan()
        nowMs = System.currentTimeMillis()
        ticking = true
    }

    override fun onPause() {
        ticking = false
        Wearable.getDataClient(this).removeListener(this)
        super.onPause()
    }

    override fun onDataChanged(dataEvents: DataEventBuffer) {
        plan = repository.readPlan()
        nowMs = System.currentTimeMillis()
    }

    @Composable
    private fun FaceScreen() {
        val context = LocalContext.current

        if (ticking) {
            LaunchedEffect(Unit) {
                while (true) {
                    nowMs = System.currentTimeMillis()
                    delay(1000L)
                }
            }
        }

        // Reading faceVersion subscribes this composable, so a
        // "Got it" tap re-renders the face without the button.
        @Suppress("UNUSED_EXPRESSION")
        faceVersion

        val frame = plan?.let { WatchFaceEngine.faceAt(it, nowMs) }
        val dismissed = frame?.let { GotItStore.isDismissed(context, it.fromUtc) } ?: false
        val face = computeFaceState(plan, nowMs, showHelp = showHelp, gotItDismissed = dismissed)
        val reduceMotion = isReduceMotionOn(context)

        val fade = remember(face.kind) { Animatable(if (reduceMotion) 1f else 0f) }
        LaunchedEffect(face.kind, reduceMotion) {
            if (reduceMotion) {
                fade.snapTo(1f)
            } else {
                fade.animateTo(1f, tween(durationMillis = 250))
            }
        }

        val onGotIt: () -> Unit = {
            frame?.let { f ->
                GotItStore.dismiss(context, f.fromUtc)
                try {
                    TileService.getUpdater(context)
                        .requestUpdate(ImprovTileService::class.java)
                } catch (_: Exception) {
                    // Best effort; the dismissal is stored either way.
                }
                faceVersion++
            }
        }
        val onCall: (String) -> Unit = { uri ->
            try {
                context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse(uri)))
            } catch (_: Exception) {
                // No dialer on the watch: the number stays on screen.
            }
        }

        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(
                    if (face.kind == FaceKind.LEAVE) {
                        Color(FaceColors.AMBER)
                    } else {
                        Color(FaceColors.GROUND)
                    }
                )
                .pointerInput(Unit) {
                    detectTapGestures(onLongPress = { showHelp = true })
                },
            contentAlignment = Alignment.Center
        ) {
            Box(modifier = Modifier.alpha(fade.value)) {
                FaceContent(
                    face = face,
                    reduceMotion = reduceMotion,
                    onGotIt = onGotIt,
                    onCall = onCall,
                    onCloseHelp = { showHelp = false }
                )
            }
        }
    }

    companion object {
        const val EXTRA_SHOW_HELP = "show_help"
    }
}

@Composable
private fun FaceContent(
    face: FaceState,
    reduceMotion: Boolean,
    onGotIt: () -> Unit,
    onCall: (String) -> Unit,
    onCloseHelp: () -> Unit
) {
    when (face.kind) {
        FaceKind.LEAVE -> LeaveContent(face, onGotIt)
        FaceKind.HELP -> HelpContent(face, onCall, onCloseHelp)
        FaceKind.PLACEHOLDER -> PlaceholderContent(face)
        else -> RingContent(face, reduceMotion)
    }
}

@Composable
private fun RingContent(face: FaceState, reduceMotion: Boolean) {
    val springInterpolator = remember { PathInterpolator(0.34f, 1.56f, 0.64f, 1f) }
    // Compile fix: face.progress -> face.ringProgress (FaceState's real field)
    val ringProgress by animateFloatAsState(
        targetValue = face.ringProgress,
        animationSpec = if (reduceMotion) {
            tween(0)
        } else {
            tween(
                durationMillis = 500,
                easing = Easing { fraction -> springInterpolator.getInterpolation(fraction) }
            )
        },
        label = "ring"
    )
    val ringColor = when (face.kind) {
        FaceKind.NEXT -> FaceColors.AMBER
        else -> FaceColors.LEAF
    }
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(8.dp),
        contentAlignment = Alignment.Center
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            drawArc(
                color = Color(FaceColors.TRACK),
                startAngle = -90f,
                sweepAngle = 360f,
                useCenter = false,
                style = Stroke(width = 8.dp.toPx(), cap = StrokeCap.Round)
            )
            drawArc(
                color = Color(ringColor),
                startAngle = -90f,
                sweepAngle = 360f * ringProgress.coerceIn(0f, 1f),
                useCenter = false,
                style = Stroke(width = 8.dp.toPx(), cap = StrokeCap.Round)
            )
        }
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
            modifier = Modifier.padding(horizontal = 20.dp)
        ) {
            if (face.kind == FaceKind.DONE) {
                Text(
                    text = "✓",
                    color = Color(FaceColors.LEAF),
                    fontSize = 28.sp,
                    textAlign = TextAlign.Center
                )
            }
            // Compile fix: face.countdownText -> face.countdownLabel (FaceState's real field)
            if (face.countdownLabel.isNotEmpty()) {
                Text(
                    text = face.countdownLabel,
                    color = Color(FaceColors.INK),
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Bold,
                    style = TextStyle(fontFeatureSettings = "tnum"),
                    textAlign = TextAlign.Center
                )
            }
            Text(
                text = face.headline,
                color = Color(FaceColors.INK),
                fontSize = 16.sp,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center
            )
            if (face.subline.isNotEmpty()) {
                Text(
                    text = face.subline,
                    color = Color(FaceColors.MUTED),
                    fontSize = 13.sp,
                    textAlign = TextAlign.Center
                )
            }
        }
    }
}

@Composable
private fun LeaveContent(face: FaceState, onGotIt: () -> Unit) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp)
    ) {
        Text(
            text = face.headline,
            color = Color(FaceColors.AMBER_INK),
            fontSize = 20.sp,
            fontWeight = FontWeight.Bold,
            textAlign = TextAlign.Center
        )
        if (face.blockTitle.isNotEmpty()) {
            Text(
                text = face.blockTitle,
                color = Color(FaceColors.AMBER_INK),
                fontSize = 16.sp,
                textAlign = TextAlign.Center
            )
        }
        if (face.subline.isNotEmpty()) {
            Text(
                text = face.subline,
                color = Color(FaceColors.AMBER_INK),
                fontSize = 14.sp,
                textAlign = TextAlign.Center
            )
        }
        if (face.showGotItButton) {
            Button(
                onClick = onGotIt,
                colors = ButtonDefaults.buttonColors(
                    backgroundColor = Color(FaceColors.AMBER_INK),
                    contentColor = Color(FaceColors.AMBER)
                ),
                modifier = Modifier.padding(top = 8.dp)
            ) {
                Text(text = "Got it")
            }
        }
    }
}

@Composable
private fun HelpContent(
    face: FaceState,
    onCall: (String) -> Unit,
    onCloseHelp: () -> Unit
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
        modifier = Modifier
            .fillMaxSize()
            .clickable { onCloseHelp() }
            .padding(horizontal = 16.dp)
    ) {
        face.helpNumber?.let { number ->
            Text(
                text = number,
                color = Color(FaceColors.INK),
                fontSize = 40.sp,
                fontWeight = FontWeight.Bold,
                style = TextStyle(fontFeatureSettings = "tnum"),
                textAlign = TextAlign.Center
            )
        }
        // Compile fix: face.helpPlace is String?; use safe call ?.isNotEmpty()
        // with elvis defaulting to false, never a bare dereference.
        if (face.helpPlace?.isNotEmpty() == true) {
            Text(
                // Compile fix: face.helpPlace is String?; the elvis
                // guarantees a String where the Text parameter expects one.
                text = face.helpPlace ?: "",
                color = Color(FaceColors.MUTED),
                fontSize = 14.sp,
                textAlign = TextAlign.Center
            )
        }
        face.helpDialUri?.let { uri ->
            Button(
                onClick = { onCall(uri) },
                colors = ButtonDefaults.buttonColors(
                    backgroundColor = Color(FaceColors.CORAL),
                    contentColor = Color(FaceColors.INK)
                ),
                modifier = Modifier.padding(top = 8.dp)
            ) {
                Text(text = "Call")
            }
        }
    }
}

@Composable
private fun PlaceholderContent(face: FaceState) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 18.dp)
    ) {
        if (face.headline.isNotEmpty()) {
            Text(
                text = face.headline,
                color = Color(FaceColors.INK),
                fontSize = 16.sp,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center
            )
        }
        // Compile fix: face.message -> face.placeholderMessage (FaceState's real field)
        Text(
            text = face.placeholderMessage,
            color = Color(FaceColors.MUTED),
            fontSize = 13.sp,
            textAlign = TextAlign.Center
        )
    }
}
