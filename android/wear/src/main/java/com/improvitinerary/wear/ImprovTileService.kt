package com.improvitinerary.wear

import android.content.Context
import android.content.Intent
import android.net.Uri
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
// Help is a small "Help" text region at the top (a platform forced
// change: long press on a Tile belongs to the system).
//
// Compile fix (build 28 point 2): Futures.immediateFuture requires
// com.google.guava:guava, now declared in build.gradle.
// ---------------------------------------------------------------------------

private const val HELP_CLICKABLE_ID = "help_tap"
private const val CALL_CLICKABLE_ID = "call_tap"
private const val GOT_IT_CLICKABLE_ID = "got_it_tap"
private const val OPEN_ACTIVITY_CLICKABLE_ID = "open_activity_tap"

class ImprovTileService : TileService() {

    override fun onTileRequest(
        requestParams: RequestBuilders.TileRequest,
    ): ListenableFuture<TileBuilders.Tile> {
        val plan = loadPlan()

        // Build a timeline with one entry per frame boundary.
        val timelineBuilder = TimelineBuilders.Timeline.Builder()

        if (plan == null || plan.frames.isEmpty()) {
            // Single placeholder entry, no time bound.
            val layout = buildPlaceholderLayout(plan)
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
            for (frame in plan.frames) {
                val fromMs = parseUtcMs(frame.fromUtc) ?: continue
                val untilMs = parseUtcMs(frame.untilUtc) ?: continue

                val faceState = computeFaceStateForTile(plan, frame)
                val layout = buildFaceLayout(faceState, plan, frame)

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

    /**
     * Compute the face state at a frame boundary for the Tile.
     * The count is computed from targetUtc minus the frame's window
     * start (not live clock), which is the honest tile behavior.
     */
    private fun computeFaceStateForTile(plan: WatchPlan, frame: WatchFrame): FaceState {
        // Use the frame's window start as "now" for the tile, so the
        // count is correct at each boundary.
        val boundaryMs = parseUtcMs(frame.fromUtc) ?: System.currentTimeMillis()
        val dismissed = GotItStore.isDismissed(applicationContext, frame.fromUtc)
        return computeFaceState(plan, boundaryMs, gotItDismissed = dismissed)
    }

    // -- Layout builders ----------------------------------------------------

    private fun buildPlaceholderLayout(plan: WatchPlan?): LayoutElementBuilders.LayoutElement {
        val col = Column.Builder()
            .setWidth(expand())
            .setHeight(expand())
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

    private fun buildFaceLayout(
        face: FaceState,
        plan: WatchPlan?,
        frame: WatchFrame? = null,
    ): LayoutElementBuilders.LayoutElement {
        return when (face.kind) {
            FaceKind.HELP -> buildHelpLayout(face)
            FaceKind.LEAVE -> buildLeaveLayout(face, plan, frame)
            FaceKind.DONE -> buildDoneLayout(face, plan)
            FaceKind.NOW -> buildRingLayout(face, plan)
            FaceKind.NEXT -> buildRingLayout(face, plan)
            FaceKind.PLACEHOLDER -> buildPlaceholderLayout(plan)
        }
    }

    /**
     * Ring layout for Next and Now faces. An arc (progress ring) with
     * the countdown inside, the block title, and subline or then line.
     */
    private fun buildRingLayout(
        face: FaceState,
        plan: WatchPlan?,
    ): LayoutElementBuilders.LayoutElement {
        val col = Column.Builder()
            .setWidth(expand())
            .setHeight(expand())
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

        // Arc with countdown inside
        val sweepDegrees = face.ringProgress * 360f
        col.addContent(
            Box.Builder()
                .setWidth(dp(92f))
                .setHeight(dp(92f))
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
                                        .setSize(sp(30f))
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
                                        .setSize(sp(12f))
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
     * Leave face: full amber background, "Time to leave", block title,
     * start time, and a "Got it" button.
     */
    private fun buildLeaveLayout(
        face: FaceState,
        plan: WatchPlan?,
        frame: WatchFrame?,
    ): LayoutElementBuilders.LayoutElement {
        val col = Column.Builder()
            .setWidth(expand())
            .setHeight(expand())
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
                                    .setTop(dp(8f))
                                    .setBottom(dp(8f))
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

        return Box.Builder()
            .setWidth(expand())
            .setHeight(expand())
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
    ): LayoutElementBuilders.LayoutElement {
        val col = Column.Builder()
            .setWidth(expand())
            .setHeight(expand())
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
     * Help face: the number at large size, the place, and a "Call"
     * button firing ACTION_DIAL.
     */
    private fun buildHelpLayout(face: FaceState): LayoutElementBuilders.LayoutElement {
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
     * target. When tapped, the tile reloads in help mode.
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
                        ModifiersBuilders.Padding.Builder()
                            .setAll(dp(4f))
                            .build()
                    )
                    .setClickable(
                        ModifiersBuilders.Clickable.Builder()
                            .setId(HELP_CLICKABLE_ID)
                            .setOnClick(
                                ActionBuilders.LaunchAction.Builder()
                                    .setAndroidActivity(
                                        ActionBuilders.AndroidActivity.Builder()
                                            .setPackageName("com.improvitinerary.wear")
                                            .setClassName(
                                                "com.improvitinerary.wear.WearMainActivity"
                                            )
                                            .addKeyToExtraMapping(
                                                "show_help",
                                                ActionBuilders.AndroidBooleanExtra.Builder()
                                                    .setValue(true)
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
    }
}
