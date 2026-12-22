package com.improvitinerary.wear

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.BatteryManager
import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.ColorBuilders.argb
import androidx.wear.protolayout.DimensionBuilders.dp
import androidx.wear.protolayout.DimensionBuilders.sp
import androidx.wear.protolayout.DimensionBuilders.degrees
import androidx.wear.protolayout.DimensionBuilders.expand
import androidx.wear.protolayout.DimensionBuilders.wrap
import androidx.wear.protolayout.LayoutElementBuilders
import androidx.wear.protolayout.LayoutElementBuilders.Arc
import androidx.wear.protolayout.LayoutElementBuilders.ArcLine
import androidx.wear.protolayout.LayoutElementBuilders.Box
import androidx.wear.protolayout.LayoutElementBuilders.Column
import androidx.wear.protolayout.LayoutElementBuilders.FontStyle
import androidx.wear.protolayout.LayoutElementBuilders.Row
import androidx.wear.protolayout.LayoutElementBuilders.Spacer
import androidx.wear.protolayout.LayoutElementBuilders.Text
import androidx.wear.protolayout.ModifiersBuilders
import androidx.wear.protolayout.ResourceBuilders
import androidx.wear.protolayout.TimelineBuilders
import androidx.wear.protolayout.TypeBuilders
import androidx.wear.tiles.RequestBuilders
import androidx.wear.tiles.TileBuilders
import androidx.wear.tiles.TileService
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture

// ---------------------------------------------------------------------------
// ImprovTileService: the Wear OS Tile showing the current face.
//
// BUILD NOTE: uncompiled. Written against the Wear Tiles 1.4+ API.
// The compile proof is the Codemagic workflow.
//
// The Tile shows one face per frame boundary, using a
// TimelineBuilders.Timeline with one entry per frame. The count at
// each boundary is computed from that frame's targetUtc minus the
// frame's window start: correct at each boundary, at most one frame
// width stale between boundaries. The tile never claims a live
// ticking countdown.
//
// Slice 8: frames longer than 30 minutes are subdivided into 15
// minute entries, each computing its face state at its own boundary.
//
// Help is a small "Help" text region at the top (a platform forced
// change: long press on a Tile belongs to the system).
//
// Slice 11: the Help tap target now launches HelpTapActivity, a
// no display trampoline that writes a SharedPreferences flag so
// the help layout renders tile locally on the next tile request,
// without opening the Activity. The Activity route stays as
// fallback. (Settlement correction: an earlier draft of this
// comment said LoadAction; a tile LoadAction runs no app code
// and cannot write the flag, so the trampoline carries it.)
//
// Compile fix (build 28 point 2): Futures.immediateFuture requires
// com.google.guava:guava, now declared in build.gradle.
// ---------------------------------------------------------------------------

private const val HELP_CLICKABLE_ID = "help_tap"
private const val CALL_CLICKABLE_ID = "call_tap"
private const val GOT_IT_CLICKABLE_ID = "got_it_tap"
private const val OPEN_ACTIVITY_CLICKABLE_ID = "open_activity_tap"

// Slice 11: SharedPreferences key and timeout for the tile local help flag.
private const val HELP_FLAG_KEY = "tile_help_requested"
private const val HELP_FLAG_TIMEOUT_MS = 60_000L

// Slice 9: threshold in milliseconds for Got It mis-tap recovery.
private const val GOT_IT_RECOVERY_MS = 5 * 60 * 1000L

class ImprovTileService : TileService() {

    override fun onTileRequest(
        requestParams: RequestBuilders.TileRequest,
    ): ListenableFuture<TileBuilders.Tile> {
        val plan = loadPlan()

        // Slice 10: read battery level from sticky broadcast.
        val batteryPct = readBatteryPercent()
        val showLowBattery = batteryPct < 15

        // Slice 11: check and consume the help flag.
        val helpRequested = consumeHelpFlag()

        // Build a timeline with one entry per frame boundary.
        val timelineBuilder = TimelineBuilders.Timeline.Builder()

        if (plan == null || plan.frames.isEmpty()) {
            // Single placeholder entry, no time bound.
            val layout = buildPlaceholderLayout(plan, showLowBattery)
            timelineBuilder.addTimelineEntry(
                TimelineBuilders.TimelineEntry.Builder()
                    .setLayout(
                        LayoutElementBuilders.Layout.Builder()
                            .setRoot(layout)
                            .build()
                    )
                    .build()
            )
        } else {
            // Slice 11: if help was requested and the plan has valid help,
            // render the help face for this single load.
            if (helpRequested && hasValidHelp(plan)) {
                val helpFace = computeFaceState(plan, System.currentTimeMillis(), showHelp = true)
                val helpLayout = buildHelpLayout(helpFace, showLowBattery)
                timelineBuilder.addTimelineEntry(
                    TimelineBuilders.TimelineEntry.Builder()
                        .setLayout(
                            LayoutElementBuilders.Layout.Builder()
                                .setRoot(helpLayout)
                                .build()
                        )
                        .build()
                )
            } else {
                for (frame in plan.frames) {
                    val fromMs = parseUtcMs(frame.fromUtc) ?: continue
                    val untilMs = parseUtcMs(frame.untilUtc) ?: continue
                    val durationMs = untilMs - fromMs

                    // Slice 8: subdivide frames longer than 30 minutes into
                    // 15 minute entries, each computing its face state at its
                    // own boundary through computeFaceStateForTile.
                    if (durationMs > 30 * 60 * 1000L) {
                        var subFrom = fromMs
                        while (subFrom < untilMs) {
                            val subUntil = minOf(subFrom + 15 * 60 * 1000L, untilMs)
                            val subFace = computeFaceStateForTileAt(plan, frame, subFrom)
                            val subLayout = buildFaceLayout(subFace, plan, frame, showLowBattery)

                            timelineBuilder.addTimelineEntry(
                                TimelineBuilders.TimelineEntry.Builder()
                                    .setValidity(
                                        TimelineBuilders.TimeInterval.Builder()
                                            .setStartMillis(subFrom)
                                            .setEndMillis(subUntil)
                                            .build()
                                    )
                                    .setLayout(
                                        LayoutElementBuilders.Layout.Builder()
                                            .setRoot(subLayout)
                                            .build()
                                    )
                                    .build()
                            )
                            subFrom = subUntil
                        }
                    } else {
                        val faceState = computeFaceStateForTile(plan, frame)
                        val layout = buildFaceLayout(faceState, plan, frame, showLowBattery)

                        timelineBuilder.addTimelineEntry(
                            TimelineBuilders.TimelineEntry.Builder()
                                .setValidity(
                                    TimelineBuilders.TimeInterval.Builder()
                                        .setStartMillis(fromMs)
                                        .setEndMillis(untilMs)
                                        .build()
                                )
                                .setLayout(
                                    LayoutElementBuilders.Layout.Builder()
                                        .setRoot(layout)
                                        .build()
                                )
                                .build()
                        )
                    }
                }

                // Slice 3: trailing placeholder entry after the plan window.
                val validUntilMs = parseUtcMs(plan.validUntilUtc)
                if (validUntilMs != null) {
                    val farFuture = validUntilMs + 365L * 24 * 60 * 60 * 1000L
                    val placeholderLayout = buildPlaceholderLayout(plan, showLowBattery)
                    timelineBuilder.addTimelineEntry(
                        TimelineBuilders.TimelineEntry.Builder()
                            .setValidity(
                                TimelineBuilders.TimeInterval.Builder()
                                    .setStartMillis(validUntilMs)
                                    .setEndMillis(farFuture)
                                    .build()
                            )
                            .setLayout(
                                LayoutElementBuilders.Layout.Builder()
                                    .setRoot(placeholderLayout)
                                    .build()
                            )
                            .build()
                    )
                }
            }
        }

        val tile = TileBuilders.Tile.Builder()
            .setResourcesVersion("1")
            .setTileTimeline(timelineBuilder.build())
            .build()

        return Futures.immediateFuture(tile)
    }

    override fun onTileResourcesRequest(
        requestParams: RequestBuilders.ResourcesRequest,
    ): ListenableFuture<ResourceBuilders.Resources> {
        // No image resources needed; all rendering is layout elements.
        return Futures.immediateFuture(
            ResourceBuilders.Resources.Builder()
                .setVersion("1")
                .build()
        )
    }

    // -- Plan loading -------------------------------------------------------

    private fun loadPlan(): WatchPlan? {
        return try {
            // The landed PlanRepository (slice 2): constructed with a
            // context, shared through ImprovWearApp, readPlan() parses.
            // (Settlement repair: as delivered this called a
            // getInstance/getPlan pair that does not exist.)
            (application as ImprovWearApp).repository.readPlan()
        } catch (_: Exception) {
            null
        }
    }

    private fun parseUtcMs(iso: String): Long? {
        return try {
            java.time.Instant.parse(iso).toEpochMilli()
        } catch (_: Exception) {
            null
        }
    }

    // Slice 10: read battery percentage from sticky broadcast.
    private fun readBatteryPercent(): Int {
        return try {
            val batteryStatus: Intent? = applicationContext.registerReceiver(
                null, IntentFilter(Intent.ACTION_BATTERY_CHANGED)
            )
            if (batteryStatus != null) {
                val level = batteryStatus.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
                val scale = batteryStatus.getIntExtra(BatteryManager.EXTRA_SCALE, -1)
                if (level >= 0 && scale > 0) (level * 100) / scale else 100
            } else {
                100
            }
        } catch (_: Exception) {
            100
        }
    }

    // Slice 11: consume the help flag from SharedPreferences.
    // Returns true if the flag was set and is still within the 60 second
    // timeout window; clears the flag after reading.
    private fun consumeHelpFlag(): Boolean {
        val prefs = applicationContext.getSharedPreferences(
            "improv_wear_prefs", Context.MODE_PRIVATE
        )
        val flagTime = prefs.getLong(HELP_FLAG_KEY, 0L)
        if (flagTime == 0L) return false
        // Clear the flag immediately.
        prefs.edit().remove(HELP_FLAG_KEY).apply()
        val elapsed = System.currentTimeMillis() - flagTime
        return elapsed in 0..HELP_FLAG_TIMEOUT_MS
    }

    /**
     * Compute the face state at a frame boundary for the Tile.
     * The count is computed from targetUtc minus the frame's window
     * start (not live clock), which is the honest tile behavior.
     */
    private fun computeFaceStateForTile(plan: WatchPlan, frame: WatchFrame): FaceState {
        // Use the frame's window start as "now" for the tile, so the
        // count is correct at each boundary.
        val boundaryMs = parseUtcMs(frame.fromUtc) ?: System.currentTimeMillis()
        // Slice 9: Got It mis-tap recovery. If the dismissal is active
        // but more than 5 minutes remain to the target, clear it for
        // this render so the button and warning return.
        val dismissed = resolveGotItDismissal(frame, boundaryMs)
        return computeFaceState(plan, boundaryMs, gotItDismissed = dismissed)
    }

    /**
     * Slice 8: compute the face state at an arbitrary boundary within
     * a frame, for subdivided long frames.
     */
    private fun computeFaceStateForTileAt(plan: WatchPlan, frame: WatchFrame, atMs: Long): FaceState {
        val dismissed = resolveGotItDismissal(frame, atMs)
        return computeFaceState(plan, atMs, gotItDismissed = dismissed)
    }

    /**
     * Slice 9: resolve the Got It dismissal with mis-tap recovery.
     * If the frame has an active dismissal but more than 5 minutes
     * remain to the target, the dismissal is cleared for this render.
     */
    private fun resolveGotItDismissal(frame: WatchFrame, nowMs: Long): Boolean {
        val rawDismissed = GotItStore.isDismissed(applicationContext, frame.fromUtc)
        if (!rawDismissed) return false
        // If this is a leave frame with more than 5 minutes remaining,
        // clear the dismissal so the button returns.
        if (frame.phase == "leave") {
            val targetMs = frame.targetUtc?.let { parseUtcMs(it) }
            if (targetMs != null && (targetMs - nowMs) > GOT_IT_RECOVERY_MS) {
                // Clear the stored dismissal so it does not persist.
                GotItStore.clearDismissal(applicationContext, frame.fromUtc)
                return false
            }
        }
        return true
    }

    // -- Layout builders ----------------------------------------------------

    private fun buildPlaceholderLayout(
        plan: WatchPlan?,
        showLowBattery: Boolean,
    ): LayoutElementBuilders.LayoutElement {
        val col = Column.Builder()
            .setWidth(expand())
            // Compile fix (build 32): Column.Builder in protolayout 1.2.1
            // does not carry setVerticalAlignment. The Column wraps its
            // content height; the outer Box centers it vertically.
            .setHeight(wrap())
            .setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER)

        // Help tap region at top (if plan has valid help)
        if (hasValidHelp(plan)) {
            col.addContent(buildHelpTapRegion())
        }

        col.addContent(Spacer.Builder().setHeight(dp(24f)).build())

        // Trip title if known
        val tripTitle = plan?.tripTitle?.takeIf { it.isNotBlank() }
        if (tripTitle != null) {
            col.addContent(
                Text.Builder()
                    .setText(tripTitle)
                    .setFontStyle(
                        FontStyle.Builder()
                            .setSize(sp(16f))
                            .setColor(argb(FaceColors.INK))
                            .setWeight(LayoutElementBuilders.FONT_WEIGHT_BOLD)
                            .build()
                    )
                    .setMaxLines(2)
                    .build()
            )
            col.addContent(Spacer.Builder().setHeight(dp(8f)).build())
        }

        col.addContent(
            Text.Builder()
                .setText("Open Improv Itinerary on your phone")
                .setFontStyle(
                    FontStyle.Builder()
                        .setSize(sp(13f))
                        .setColor(argb(FaceColors.MUTED))
                        .build()
                )
                .setMaxLines(3)
                .build()
        )

        // Slice 10: low battery line
        if (showLowBattery) {
            col.addContent(Spacer.Builder().setHeight(dp(8f)).build())
            col.addContent(
                Text.Builder()
                    .setText("Low battery")
                    .setFontStyle(
                        FontStyle.Builder()
                            .setSize(sp(12f))
                            .setColor(argb(FaceColors.MUTED))
                            .build()
                    )
                    .build()
            )
        }

        return Box.Builder()
            .setWidth(expand())
            .setHeight(expand())
            // Compile fix (build 32): vertical centering moved from
            // Column (which lacks the member in protolayout 1.2.1) to
            // this Box wrapper. Box.Builder.setVerticalAlignment exists
            // since protolayout 1.0.0.
            .setVerticalAlignment(LayoutElementBuilders.VERTICAL_ALIGN_CENTER)
            .setModifiers(
                ModifiersBuilders.Modifiers.Builder()
                    .setBackground(
                        ModifiersBuilders.Background.Builder()
                            .setColor(argb(FaceColors.GROUND))
                            .build()
                    )
                    .build()
            )
            .addContent(col.build())
            .build()
    }

    private fun buildFaceLayout(
        face: FaceState,
        plan: WatchPlan?,
        frame: WatchFrame? = null,
        showLowBattery: Boolean,
    ): LayoutElementBuilders.LayoutElement {
        return when (face.kind) {
            FaceKind.HELP -> buildHelpLayout(face, showLowBattery)
            FaceKind.LEAVE -> buildLeaveLayout(face, plan, frame, showLowBattery)
            FaceKind.DONE -> buildDoneLayout(face, plan, showLowBattery)
            FaceKind.NOW -> buildRingLayout(face, plan, showLowBattery)
            FaceKind.NEXT -> buildRingLayout(face, plan, showLowBattery)
            FaceKind.PLACEHOLDER -> buildPlaceholderLayout(plan, showLowBattery)
        }
    }

    /**
     * Ring layout for Next and Now faces. An arc (progress ring) with
     * the countdown inside, the block title, and subline or then line.
     */
    private fun buildRingLayout(
        face: FaceState,
        plan: WatchPlan?,
        showLowBattery: Boolean,
    ): LayoutElementBuilders.LayoutElement {
        val col = Column.Builder()
            .setWidth(expand())
            // Compile fix (build 32): Column.Builder in protolayout 1.2.1
            // does not carry setVerticalAlignment. The Column wraps its
            // content height; the outer Box centers it vertically.
            .setHeight(wrap())
            .setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER)

        // Top bar: Help tap + day label
        val topRow = Row.Builder()
            .setWidth(expand())

        if (hasValidHelp(plan)) {
            topRow.addContent(buildHelpTapRegion())
        }
        topRow.addContent(Spacer.Builder().setWidth(expand()).build())
        topRow.addContent(
            Text.Builder()
                .setText(face.dayLabel)
                .setFontStyle(
                    FontStyle.Builder()
                        .setSize(sp(11f))
                        .setColor(argb(FaceColors.MUTED))
                        .build()
                )
                .build()
        )
        col.addContent(topRow.build())

        // Slice 5: ring Box from dp(92f) to dp(100f), countdown number
        // from sp(30f) to sp(40f), qualifier from sp(12f) to sp(10f).
        // Arc with countdown inside
        val sweepDegrees = face.ringProgress * 360f
        col.addContent(
            Box.Builder()
                .setWidth(dp(100f))
                .setHeight(dp(100f))
                .addContent(
                    Arc.Builder()
                        .setAnchorAngle(degrees(0f))
                        .setAnchorType(LayoutElementBuilders.ARC_ANCHOR_START)
                        .addContent(
                            ArcLine.Builder()
                                .setLength(degrees(360f))
                                .setThickness(dp(8f))
                                .setColor(argb(FaceColors.TRACK))
                                .build()
                        )
                        .build()
                )
                .addContent(
                    Arc.Builder()
                        .setAnchorAngle(degrees(0f))
                        .setAnchorType(LayoutElementBuilders.ARC_ANCHOR_START)
                        .addContent(
                            ArcLine.Builder()
                                .setLength(degrees(sweepDegrees))
                                .setThickness(dp(8f))
                                .setColor(argb(face.ringColorArgb))
                                .build()
                        )
                        .build()
                )
                .addContent(
                    Column.Builder()
                        .setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER)
                        .addContent(
                            Text.Builder()
                                .setText("${face.countdownMinutes ?: 0}")
                                .setFontStyle(
                                    FontStyle.Builder()
                                        .setSize(sp(40f))
                                        .setColor(argb(face.textArgb))
                                        .setWeight(LayoutElementBuilders.FONT_WEIGHT_BOLD)
                                        .build()
                                )
                                .build()
                        )
                        .addContent(
                            Text.Builder()
                                .setText(
                                    if (face.kind == FaceKind.NOW) "min left" else "min to go"
                                )
                                .setFontStyle(
                                    FontStyle.Builder()
                                        .setSize(sp(10f))
                                        .setColor(argb(FaceColors.MUTED))
                                        .build()
                                )
                                .build()
                        )
                        .build()
                )
                .build()
        )

        // Block title
        col.addContent(
            Text.Builder()
                .setText(face.headline)
                .setFontStyle(
                    FontStyle.Builder()
                        .setSize(sp(16f))
                        .setColor(argb(face.textArgb))
                        .setWeight(LayoutElementBuilders.FONT_WEIGHT_BOLD)
                        .build()
                )
                .setMaxLines(1)
                .setOverflow(LayoutElementBuilders.TEXT_OVERFLOW_ELLIPSIZE_END)
                .build()
        )

        // Subline ("starts 9:20 AM") for Next face
        if (face.subline.isNotEmpty()) {
            col.addContent(
                Text.Builder()
                    .setText(face.subline)
                    .setFontStyle(
                        FontStyle.Builder()
                            .setSize(sp(12f))
                            .setColor(argb(FaceColors.MUTED))
                            .build()
                    )
                    .build()
            )
        }

        // Then line for Now face
        if (face.thenLine != null) {
            col.addContent(Spacer.Builder().setHeight(dp(4f)).build())
            col.addContent(
                Text.Builder()
                    .setText(face.thenLine)
                    .setFontStyle(
                        FontStyle.Builder()
                            .setSize(sp(12f))
                            .setColor(argb(FaceColors.MUTED))
                            .build()
                    )
                    .setMaxLines(1)
                    .setOverflow(LayoutElementBuilders.TEXT_OVERFLOW_ELLIPSIZE_END)
                    .build()
            )
        }

        // Slice 10: low battery line
        if (showLowBattery) {
            col.addContent(Spacer.Builder().setHeight(dp(4f)).build())
            col.addContent(
                Text.Builder()
                    .setText("Low battery")
                    .setFontStyle(
                        FontStyle.Builder()
                            .setSize(sp(12f))
                            .setColor(argb(FaceColors.MUTED))
                            .build()
                    )
                    .build()
            )
        }

        return Box.Builder()
            .setWidth(expand())
            .setHeight(expand())
            // Compile fix (build 32): vertical centering moved from
            // Column (which lacks the member in protolayout 1.2.1) to
            // this Box wrapper. Box.Builder.setVerticalAlignment exists
            // since protolayout 1.0.0.
            .setVerticalAlignment(LayoutElementBuilders.VERTICAL_ALIGN_CENTER)
            .setModifiers(
                ModifiersBuilders.Modifiers.Builder()
                    .setBackground(
                        ModifiersBuilders.Background.Builder()
                            .setColor(argb(FaceColors.GROUND))
                            .build()
                    )
                    .build()
            )
            .addContent(col.build())
            .build()
    }

    /**
     * Leave face: full amber background, "Time to leave", block title,
     * start time, and a "Got it" button.
     */
    private fun buildLeaveLayout(
        face: FaceState,
        plan: WatchPlan?,
        frame: WatchFrame?,
        showLowBattery: Boolean,
    ): LayoutElementBuilders.LayoutElement {
        val col = Column.Builder()
            .setWidth(expand())
            // Compile fix (build 32): Column.Builder in protolayout 1.2.1
            // does not carry setVerticalAlignment. The Column wraps its
            // content height; the outer Box centers it vertically.
            .setHeight(wrap())
            .setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER)

        // Top bar
        val topRow = Row.Builder().setWidth(expand())
        if (hasValidHelp(plan)) {
            topRow.addContent(buildHelpTapRegion(overAmber = true))
        }
        topRow.addContent(Spacer.Builder().setWidth(expand()).build())
        topRow.addContent(
            Text.Builder()
                .setText(face.dayLabel)
                .setFontStyle(
                    FontStyle.Builder()
                        .setSize(sp(11f))
                        .setColor(argb(0xFF4A3512.toInt()))
                        .build()
                )
                .build()
        )
        col.addContent(topRow.build())
        col.addContent(Spacer.Builder().setHeight(dp(14f)).build())

        // "Time to leave"
        col.addContent(
            Text.Builder()
                .setText("Time to leave")
                .setFontStyle(
                    FontStyle.Builder()
                        .setSize(sp(24f))
                        .setColor(argb(FaceColors.AMBER_INK))
                        .setWeight(LayoutElementBuilders.FONT_WEIGHT_BOLD)
                        .build()
                )
                .build()
        )
        col.addContent(Spacer.Builder().setHeight(dp(10f)).build())

        // Block title (FaceState.blockTitle carries the frame's next
        // block title for the Leave face; settlement repair: as
        // delivered, this block rendered the start time a second time
        // where the title belongs, because computeFaceState had not
        // surfaced the title).
        if (face.blockTitle.isNotEmpty()) {
            col.addContent(
                Text.Builder()
                    .setText(face.blockTitle)
                    .setFontStyle(
                        FontStyle.Builder()
                            .setSize(sp(16f))
                            .setColor(argb(FaceColors.AMBER_INK))
                            .setWeight(LayoutElementBuilders.FONT_WEIGHT_BOLD)
                            .build()
                    )
                    .setMaxLines(1)
                    .setOverflow(LayoutElementBuilders.TEXT_OVERFLOW_ELLIPSIZE_END)
                    .build()
            )
        }

        // Start time
        if (face.subline.isNotEmpty()) {
            col.addContent(
                Text.Builder()
                    .setText(face.subline)
                    .setFontStyle(
                        FontStyle.Builder()
                            .setSize(sp(12f))
                            .setColor(argb(0xFF4A3512.toInt()))
                            .build()
                    )
                    .build()
            )
        }

        col.addContent(Spacer.Builder().setHeight(dp(12f)).build())

        // "Got it" button — local dismissal only. The click launches
        // GotItActivity, which writes the dismissal and asks for a
        // tile update (settlement wiring of the delivery's (c) item 4:
        // a tile LoadAction runs no app code, so the SharedPreferences
        // write the spec names has to happen in an activity).
        // Slice 4: vertical padding increased from dp(8f) to dp(12f).
        if (face.showGotItButton && frame != null) {
            col.addContent(
                Text.Builder()
                    .setText("Got it")
                    .setFontStyle(
                        FontStyle.Builder()
                            .setSize(sp(14f))
                            .setColor(argb(FaceColors.AMBER))
                            .setWeight(LayoutElementBuilders.FONT_WEIGHT_BOLD)
                            .build()
                    )
                    .setModifiers(
                        ModifiersBuilders.Modifiers.Builder()
                            .setBackground(
                                ModifiersBuilders.Background.Builder()
                                    .setColor(argb(FaceColors.AMBER_INK))
                                    .setCorner(
                                        ModifiersBuilders.Corner.Builder()
                                            .setRadius(dp(999f))
                                            .build()
                                    )
                                    .build()
                            )
                            .setPadding(
                                ModifiersBuilders.Padding.Builder()
                                    .setStart(dp(18f))
                                    .setEnd(dp(18f))
                                    // Slice 4: vertical padding from dp(8f) to dp(12f)
                                    .setTop(dp(12f))
                                    .setBottom(dp(12f))
                                    .build()
                            )
                            .setClickable(
                                ModifiersBuilders.Clickable.Builder()
                                    .setId(GOT_IT_CLICKABLE_ID)
                                    .setOnClick(
                                        ActionBuilders.LaunchAction.Builder()
                                            .setAndroidActivity(
                                                ActionBuilders.AndroidActivity.Builder()
                                                    .setPackageName("com.improvitinerary.wear")
                                                    .setClassName(
                                                        "com.improvitinerary.wear.GotItActivity"
                                                    )
                                                    .addKeyToExtraMapping(
                                                        "frame_from_utc",
                                                        ActionBuilders.AndroidStringExtra.Builder()
                                                            .setValue(frame.fromUtc)
                                                            .build()
                                                    )
                                                    .build()
                                            )
                                            .build()
                                    )
                                    .build()
                            )
                            .build()
                    )
                    .build()
            )
        }

        // Slice 10: low battery line
        if (showLowBattery) {
            col.addContent(Spacer.Builder().setHeight(dp(8f)).build())
            col.addContent(
                Text.Builder()
                    .setText("Low battery")
                    .setFontStyle(
                        FontStyle.Builder()
                            .setSize(sp(12f))
                            .setColor(argb(0xFF4A3512.toInt()))
                            .build()
                    )
                    .build()
            )
        }

        return Box.Builder()
            .setWidth(expand())
            .setHeight(expand())
            // Compile fix (build 32): vertical centering moved from
            // Column (which lacks the member in protolayout 1.2.1) to
            // this Box wrapper. Box.Builder.setVerticalAlignment exists
            // since protolayout 1.0.0.
            .setVerticalAlignment(LayoutElementBuilders.VERTICAL_ALIGN_CENTER)
            .setModifiers(
                ModifiersBuilders.Modifiers.Builder()
                    .setBackground(
                        ModifiersBuilders.Background.Builder()
                            .setColor(argb(FaceColors.AMBER))
                            .build()
                    )
                    .build()
            )
            .addContent(col.build())
            .build()
    }

    /**
     * Done face: full leaf ring, checkmark, "Nothing left today".
     */
    private fun buildDoneLayout(
        face: FaceState,
        plan: WatchPlan?,
        showLowBattery: Boolean,
    ): LayoutElementBuilders.LayoutElement {
        val col = Column.Builder()
            .setWidth(expand())
            // Compile fix (build 32): Column.Builder in protolayout 1.2.1
            // does not carry setVerticalAlignment. The Column wraps its
            // content height; the outer Box centers it vertically.
            .setHeight(wrap())
            .setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER)

        // Top bar
        val topRow = Row.Builder().setWidth(expand())
        if (hasValidHelp(plan)) {
            topRow.addContent(buildHelpTapRegion())
        }
        topRow.addContent(Spacer.Builder().setWidth(expand()).build())
        topRow.addContent(
            Text.Builder()
                .setText(face.dayLabel)
                .setFontStyle(
                    FontStyle.Builder()
                        .setSize(sp(11f))
                        .setColor(argb(FaceColors.MUTED))
                        .build()
                )
                .build()
        )
        col.addContent(topRow.build())
        col.addContent(Spacer.Builder().setHeight(dp(16f)).build())

        // Full leaf ring with checkmark (rendered as text: ✓)
        col.addContent(
            Box.Builder()
                .setWidth(dp(84f))
                .setHeight(dp(84f))
                .addContent(
                    Arc.Builder()
                        .setAnchorAngle(degrees(0f))
                        .setAnchorType(LayoutElementBuilders.ARC_ANCHOR_START)
                        .addContent(
                            ArcLine.Builder()
                                .setLength(degrees(360f))
                                .setThickness(dp(8f))
                                .setColor(argb(FaceColors.LEAF))
                                .build()
                        )
                        .build()
                )
                .addContent(
                    Text.Builder()
                        .setText("\u2713")
                        .setFontStyle(
                            FontStyle.Builder()
                                .setSize(sp(36f))
                                .setColor(argb(FaceColors.LEAF))
                                .setWeight(LayoutElementBuilders.FONT_WEIGHT_BOLD)
                                .build()
                        )
                        .build()
                )
                .build()
        )

        col.addContent(Spacer.Builder().setHeight(dp(8f)).build())

        // "Nothing left today"
        col.addContent(
            Text.Builder()
                .setText("Nothing left today")
                .setFontStyle(
                    FontStyle.Builder()
                        .setSize(sp(16f))
                        .setColor(argb(FaceColors.INK))
                        .setWeight(LayoutElementBuilders.FONT_WEIGHT_BOLD)
                        .build()
                )
                .setMaxLines(2)
                .build()
        )

        // Slice 10: low battery line
        if (showLowBattery) {
            col.addContent(Spacer.Builder().setHeight(dp(8f)).build())
            col.addContent(
                Text.Builder()
                    .setText("Low battery")
                    .setFontStyle(
                        FontStyle.Builder()
                            .setSize(sp(12f))
                            .setColor(argb(FaceColors.MUTED))
                            .build()
                    )
                    .build()
            )
        }

        return Box.Builder()
            .setWidth(expand())
            .setHeight(expand())
            // Compile fix (build 32): vertical centering moved from
            // Column (which lacks the member in protolayout 1.2.1) to
            // this Box wrapper. Box.Builder.setVerticalAlignment exists
            // since protolayout 1.0.0.
            .setVerticalAlignment(LayoutElementBuilders.VERTICAL_ALIGN_CENTER)
            .setModifiers(
                ModifiersBuilders.Modifiers.Builder()
                    .setBackground(
                        ModifiersBuilders.Background.Builder()
                            .setColor(argb(FaceColors.GROUND))
                            .build()
                    )
                    .build()
            )
            .addContent(col.build())
            .build()
    }

    /**
     * Help face: the number at large size, the place, and a "Call"
     * button firing ACTION_DIAL.
     */
    private fun buildHelpLayout(
        face: FaceState,
        showLowBattery: Boolean,
    ): LayoutElementBuilders.LayoutElement {
        val col = Column.Builder()
            .setWidth(expand())
            .setHeight(expand())
            .setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER)

        // Top: "Help" and place label
        val topRow = Row.Builder().setWidth(expand())
        topRow.addContent(
            Text.Builder()
                .setText("Help")
                .setFontStyle(
                    FontStyle.Builder()
                        .setSize(sp(11f))
                        .setColor(argb(FaceColors.MUTED))
                        .setWeight(LayoutElementBuilders.FONT_WEIGHT_BOLD)
                        .build()
                )
                .build()
        )
        topRow.addContent(Spacer.Builder().setWidth(expand()).build())
        topRow.addContent(
            Text.Builder()
                .setText(face.helpPlace ?: "")
                .setFontStyle(
                    FontStyle.Builder()
                        .setSize(sp(11f))
                        .setColor(argb(FaceColors.MUTED))
                        .build()
                )
                .build()
        )
        col.addContent(topRow.build())
        col.addContent(Spacer.Builder().setHeight(dp(20f)).build())

        // The number, large
        col.addContent(
            Text.Builder()
                .setText(face.helpNumber ?: "")
                .setFontStyle(
                    FontStyle.Builder()
                        .setSize(sp(48f))
                        .setColor(argb(FaceColors.INK))
                        .setWeight(LayoutElementBuilders.FONT_WEIGHT_BOLD)
                        .build()
                )
                .build()
        )

        // Place label
        col.addContent(
            Text.Builder()
                .setText(face.helpPlace ?: "")
                .setFontStyle(
                    FontStyle.Builder()
                        .setSize(sp(13f))
                        .setColor(argb(FaceColors.MUTED))
                        .build()
                )
                .build()
        )

        col.addContent(Spacer.Builder().setHeight(dp(12f)).build())

        // "Call" button
        if (face.helpDialUri != null) {
            col.addContent(
                Text.Builder()
                    .setText("Call")
                    .setFontStyle(
                        FontStyle.Builder()
                            .setSize(sp(15f))
                            .setColor(argb(FaceColors.INK))
                            .setWeight(LayoutElementBuilders.FONT_WEIGHT_BOLD)
                            .build()
                    )
                    .setModifiers(
                        ModifiersBuilders.Modifiers.Builder()
                            .setBackground(
                                ModifiersBuilders.Background.Builder()
                                    .setColor(argb(FaceColors.CORAL))
                                    .setCorner(
                                        ModifiersBuilders.Corner.Builder()
                                            .setRadius(dp(999f))
                                            .build()
                                    )
                                    .build()
                            )
                            .setPadding(
                                ModifiersBuilders.Padding.Builder()
                                    .setStart(dp(22f))
                                    .setEnd(dp(22f))
                                    .setTop(dp(9f))
                                    .setBottom(dp(9f))
                                    .build()
                            )
                            .setClickable(
                                ModifiersBuilders.Clickable.Builder()
                                    .setId(CALL_CLICKABLE_ID)
                                    .setOnClick(
                                        ActionBuilders.LaunchAction.Builder()
                                            .setAndroidActivity(
                                                ActionBuilders.AndroidActivity.Builder()
                                                    .setPackageName("com.improvitinerary.wear")
                                                    .setClassName(
                                                        "com.improvitinerary.wear.DialActivity"
                                                    )
                                                    .addKeyToExtraMapping(
                                                        "dial_uri",
                                                        ActionBuilders.AndroidStringExtra.Builder()
                                                            .setValue(face.helpDialUri.toString())
                                                            .build()
                                                    )
                                                    .build()
                                            )
                                            .build()
                                    )
                                    .build()
                            )
                            .build()
                    )
                    .build()
            )
        }

        // Slice 10: low battery line
        if (showLowBattery) {
            col.addContent(Spacer.Builder().setHeight(dp(8f)).build())
            col.addContent(
                Text.Builder()
                    .setText("Low battery")
                    .setFontStyle(
                        FontStyle.Builder()
                            .setSize(sp(12f))
                            .setColor(argb(FaceColors.MUTED))
                            .build()
                    )
                    .build()
            )
        }

        return Box.Builder()
            .setWidth(expand())
            .setHeight(expand())
            .setModifiers(
                ModifiersBuilders.Modifiers.Builder()
                    .setBackground(
                        ModifiersBuilders.Background.Builder()
                            .setColor(argb(FaceColors.GROUND))
                            .build()
                    )
                    .build()
            )
            .addContent(col.build())
            .build()
    }

    /**
     * The small "Help" text region at the top of every face, as a tap
     * target. When tapped, it launches HelpTapActivity, which writes
     * a SharedPreferences flag the tile reads on its next request to
     * render help mode tile locally (slice 11). The Activity route
     * stays as fallback through the show_help intent extra.
     */
    private fun buildHelpTapRegion(
        overAmber: Boolean = false,
    ): LayoutElementBuilders.LayoutElement {
        val textColor = if (overAmber) 0xFF4A3512.toInt() else FaceColors.MUTED
        return Text.Builder()
            .setText("Help")
            .setFontStyle(
                FontStyle.Builder()
                    .setSize(sp(11f))
                    .setColor(argb(textColor))
                    .setWeight(LayoutElementBuilders.FONT_WEIGHT_BOLD)
                    .build()
            )
            .setModifiers(
                ModifiersBuilders.Modifiers.Builder()
                    .setPadding(
                        // Slice 4: padding from dp(4f) to dp(12f) on all sides.
                        ModifiersBuilders.Padding.Builder()
                            .setAll(dp(12f))
                            .build()
                    )
                    .setClickable(
                        ModifiersBuilders.Clickable.Builder()
                            .setId(HELP_CLICKABLE_ID)
                            // Slice 11: switched from a LaunchAction to
                            // WearMainActivity to a LaunchAction to
                            // HelpTapActivity. The HelpTapActivity writes
                            // the SharedPreferences flag and requests a
                            // tile update; the tile's onTileRequest reads
                            // and consumes the flag.
                            .setOnClick(
                                ActionBuilders.LaunchAction.Builder()
                                    .setAndroidActivity(
                                        ActionBuilders.AndroidActivity.Builder()
                                            .setPackageName("com.improvitinerary.wear")
                                            .setClassName(
                                                "com.improvitinerary.wear.HelpTapActivity"
                                            )
                                            .build()
                                    )
                                    .build()
                            )
                            .build()
                    )
                    .build()
            )
            .build()
    }
}
