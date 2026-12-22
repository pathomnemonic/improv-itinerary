package com.improvitinerary.wear

import org.junit.Assert.*
import org.junit.Test

// ---------------------------------------------------------------------------
// FaceRendererTest: gates G2, G3, G4.
//
// BUILD NOTE: uncompiled. The test file is ready to run with
// ./gradlew :wear:test after landing.
//
// Negative control for G2, G3, G4: the FaceRenderer does not exist at
// the head this slice starts from (cabca796), so these tests cannot
// pass before this slice.
//
// Slice 2: both this file and WatchFaceEngineTest now exercise the
// single surviving watchFaceAt in FaceRenderer, through the direct
// call here and through WatchFaceEngine's delegation in
// WatchFaceEngineTest.
// ---------------------------------------------------------------------------

class FaceRendererTest {

    // -- Test fixtures (fictional Lisbon trip) ---

    private val fixtureHelp = WatchHelp(
        emergencyNumber = "112",
        placeLabel = "Emergency, Portugal",
    )

    private val fixtureBlock1 = WatchBlock(
        title = "Bel\u00E9m Tower",
        kind = "fixed",
        timeLabel = "9:20 AM",
        startUtc = "2026-12-05T09:20:00.000Z",
        endUtc = "2026-12-05T10:20:00.000Z",
    )

    private val fixtureBlock2 = WatchBlock(
        title = "Monastery",
        kind = "fixed",
        timeLabel = "10:30 AM",
        startUtc = "2026-12-05T10:30:00.000Z",
        endUtc = "2026-12-05T12:00:00.000Z",
    )

    private val fixtureBlock3 = WatchBlock(
        title = "Past\u00E9is",
        kind = "fixed",
        timeLabel = "12:30 PM",
        startUtc = "2026-12-05T12:30:00.000Z",
        endUtc = "2026-12-05T13:00:00.000Z",
    )

    /** A plan with frames covering a full day. */
    private fun buildTestPlan(
        help: WatchHelp? = fixtureHelp,
        state: String = "today",
    ): WatchPlan {
        val validFrom = "2026-12-05T00:00:00.000Z"
        val validUntil = "2026-12-06T00:00:00.000Z"

        val frames = listOf(
            // before: 00:00 to 08:50 (before leave-by for block 1)
            WatchFrame(
                fromUtc = "2026-12-05T00:00:00.000Z",
                untilUtc = "2026-12-05T08:50:00.000Z",
                phase = "before",
                current = null,
                next = fixtureBlock1,
                targetUtc = fixtureBlock1.startUtc,
                targetKind = "start",
                blocksLeft = 3,
            ),
            // leave: 08:50 to 09:20
            WatchFrame(
                fromUtc = "2026-12-05T08:50:00.000Z",
                untilUtc = "2026-12-05T09:20:00.000Z",
                phase = "leave",
                current = null,
                next = fixtureBlock1,
                targetUtc = fixtureBlock1.startUtc,
                targetKind = "start",
                blocksLeft = 3,
            ),
            // now: 09:20 to 10:20 (block 1 running)
            WatchFrame(
                fromUtc = "2026-12-05T09:20:00.000Z",
                untilUtc = "2026-12-05T10:20:00.000Z",
                phase = "now",
                current = fixtureBlock1,
                next = fixtureBlock2,
                targetUtc = fixtureBlock1.endUtc,
                targetKind = "end",
                blocksLeft = 3,
            ),
            // between: 10:20 to 10:30
            WatchFrame(
                fromUtc = "2026-12-05T10:20:00.000Z",
                untilUtc = "2026-12-05T10:30:00.000Z",
                phase = "between",
                current = null,
                next = fixtureBlock2,
                targetUtc = fixtureBlock2.startUtc,
                targetKind = "start",
                blocksLeft = 2,
            ),
            // now: 10:30 to 12:00 (block 2 running)
            WatchFrame(
                fromUtc = "2026-12-05T10:30:00.000Z",
                untilUtc = "2026-12-05T12:00:00.000Z",
                phase = "now",
                current = fixtureBlock2,
                next = fixtureBlock3,
                targetUtc = fixtureBlock2.endUtc,
                targetKind = "end",
                blocksLeft = 2,
            ),
            // between: 12:00 to 12:30
            WatchFrame(
                fromUtc = "2026-12-05T12:00:00.000Z",
                untilUtc = "2026-12-05T12:30:00.000Z",
                phase = "between",
                current = null,
                next = fixtureBlock3,
                targetUtc = fixtureBlock3.startUtc,
                targetKind = "start",
                blocksLeft = 1,
            ),
            // now: 12:30 to 13:00 (block 3 running)
            WatchFrame(
                fromUtc = "2026-12-05T12:30:00.000Z",
                untilUtc = "2026-12-05T13:00:00.000Z",
                phase = "now",
                current = fixtureBlock3,
                next = null,
                targetUtc = fixtureBlock3.endUtc,
                targetKind = "end",
                blocksLeft = 1,
            ),
            // done: 13:00 to end of day
            WatchFrame(
                fromUtc = "2026-12-05T13:00:00.000Z",
                untilUtc = "2026-12-06T00:00:00.000Z",
                phase = "done",
                current = null,
                next = null,
                targetUtc = null,
                targetKind = null,
                blocksLeft = 0,
            ),
        )

        return WatchPlan(
            version = 1,
            generatedAtUtc = "2026-12-05T00:00:00.000Z",
            state = state,
            tripTitle = "Lisbon trip",
            dayLabel = "Day 2 of 9",
            dateISO = "2026-12-05",
            validFromUtc = validFrom,
            validUntilUtc = validUntil,
            frames = frames,
            help = help,
        )
    }

    // ===================================================================
    // G2: for each phase the renderer produces the correct color tokens
    //     and the correct text strings from Part 1 point 8.
    // ===================================================================

    @Test
    fun `before phase produces Next face with amber ring and correct text`() {
        val plan = buildTestPlan()
        // 08:00 UTC is in the "before" window
        val nowMs = java.time.Instant.parse("2026-12-05T08:00:00.000Z").toEpochMilli()
        val face = computeFaceState(plan, nowMs)

        assertEquals(FaceKind.NEXT, face.kind)
        assertEquals(FaceColors.AMBER, face.ringColorArgb)
        assertEquals(FaceColors.GROUND, face.backgroundArgb)
        assertEquals(FaceColors.INK, face.textArgb)
        // Text: "[X] min to go"
        assertTrue(face.countdownLabel.endsWith("min to go"))
        // Block title
        assertEquals("Bel\u00E9m Tower", face.headline)
        // Subline: "starts [time]"
        assertEquals("starts 9:20 AM", face.subline)
        // Day label
        assertEquals("Day 2 of 9", face.dayLabel)
    }

    @Test
    fun `between phase produces Next face with amber ring and correct text`() {
        val plan = buildTestPlan()
        // 10:25 UTC is in the "between" window (10:20 to 10:30)
        val nowMs = java.time.Instant.parse("2026-12-05T10:25:00.000Z").toEpochMilli()
        val face = computeFaceState(plan, nowMs)

        assertEquals(FaceKind.NEXT, face.kind)
        assertEquals(FaceColors.AMBER, face.ringColorArgb)
        assertTrue(face.countdownLabel.endsWith("min to go"))
        assertEquals("Monastery", face.headline)
        assertEquals("starts 10:30 AM", face.subline)
    }

    @Test
    fun `now phase produces Now face with leaf ring and correct text`() {
        val plan = buildTestPlan()
        // 09:30 UTC is in the "now" window for block 1 (09:20 to 10:20)
        val nowMs = java.time.Instant.parse("2026-12-05T09:30:00.000Z").toEpochMilli()
        val face = computeFaceState(plan, nowMs)

        assertEquals(FaceKind.NOW, face.kind)
        assertEquals(FaceColors.LEAF, face.ringColorArgb)
        assertEquals(FaceColors.GROUND, face.backgroundArgb)
        assertTrue(face.countdownLabel.endsWith("min left"))
        assertEquals("Bel\u00E9m Tower", face.headline)
        // Then line: "Then [next block] · [time]"
        assertNotNull(face.thenLine)
        assertTrue(face.thenLine!!.startsWith("Then Monastery"))
        assertTrue(face.thenLine!!.contains("\u00B7"))
    }

    @Test
    fun `now phase without next block has no then line`() {
        val plan = buildTestPlan()
        // 12:45 UTC is in the last "now" window (block 3, no next)
        val nowMs = java.time.Instant.parse("2026-12-05T12:45:00.000Z").toEpochMilli()
        val face = computeFaceState(plan, nowMs)

        assertEquals(FaceKind.NOW, face.kind)
        assertEquals("Past\u00E9is", face.headline)
        assertNull(face.thenLine)
    }

    @Test
    fun `leave phase produces Leave face with amber background and correct text`() {
        val plan = buildTestPlan()
        // 09:00 UTC is in the "leave" window (08:50 to 09:20)
        val nowMs = java.time.Instant.parse("2026-12-05T09:00:00.000Z").toEpochMilli()
        val face = computeFaceState(plan, nowMs)

        assertEquals(FaceKind.LEAVE, face.kind)
        assertEquals(FaceColors.AMBER, face.backgroundArgb)
        assertEquals(FaceColors.AMBER_INK, face.textArgb)
        assertEquals("Time to leave", face.headline)
        assertEquals("starts 9:20 AM", face.subline)
        assertTrue(face.showGotItButton)
    }

    @Test
    fun `done phase produces Done face with leaf ring and checkmark`() {
        val plan = buildTestPlan()
        // 14:00 UTC is in the "done" window
        val nowMs = java.time.Instant.parse("2026-12-05T14:00:00.000Z").toEpochMilli()
        val face = computeFaceState(plan, nowMs)

        assertEquals(FaceKind.DONE, face.kind)
        assertEquals(FaceColors.LEAF, face.ringColorArgb)
        assertEquals(1f, face.ringProgress, 0.01f)
        assertEquals("Nothing left today", face.headline)
        assertTrue(face.showCheckmark)
        assertNull(face.countdownMinutes)
    }

    @Test
    fun `help face produces Help face with number, place and dial URI`() {
        val plan = buildTestPlan()
        val nowMs = java.time.Instant.parse("2026-12-05T09:30:00.000Z").toEpochMilli()
        val face = computeFaceState(plan, nowMs, showHelp = true)

        assertEquals(FaceKind.HELP, face.kind)
        assertEquals("112", face.helpNumber)
        assertEquals("Emergency, Portugal", face.helpPlace)
        assertNotNull(face.helpDialUri)
        assertTrue(face.helpDialUri.toString().contains("112"))
        assertEquals(FaceColors.GROUND, face.backgroundArgb)
    }

    // ===================================================================
    // G3: Placeholder controls. A null plan renders the placeholder;
    //     a stale plan (instant outside its window) renders placeholder.
    // ===================================================================

    @Test
    fun `null plan renders placeholder`() {
        val nowMs = System.currentTimeMillis()
        val face = computeFaceState(null, nowMs)

        assertEquals(FaceKind.PLACEHOLDER, face.kind)
        assertEquals("Open Improv Itinerary on your phone", face.placeholderMessage)
        assertNull(face.placeholderTitle)
    }

    @Test
    fun `stale plan renders placeholder with trip title`() {
        val plan = buildTestPlan()
        // One day after the plan's validity window
        val nowMs = java.time.Instant.parse("2026-12-07T12:00:00.000Z").toEpochMilli()
        val face = computeFaceState(plan, nowMs)

        assertEquals(FaceKind.PLACEHOLDER, face.kind)
        assertEquals("Lisbon trip", face.placeholderTitle)
        assertEquals("Open Improv Itinerary on your phone", face.placeholderMessage)
    }

    @Test
    fun `upcoming plan state renders placeholder`() {
        val plan = buildTestPlan(state = "upcoming").copy(frames = emptyList())
        val nowMs = java.time.Instant.parse("2026-12-05T12:00:00.000Z").toEpochMilli()
        val face = computeFaceState(plan, nowMs)

        // watchFaceAt returns null for empty frames, so placeholder
        assertEquals(FaceKind.PLACEHOLDER, face.kind)
        assertEquals("Lisbon trip", face.placeholderTitle)
    }

    @Test
    fun `missing-day plan state renders placeholder`() {
        val plan = buildTestPlan(state = "missing-day").copy(frames = emptyList())
        val nowMs = java.time.Instant.parse("2026-12-05T12:00:00.000Z").toEpochMilli()
        val face = computeFaceState(plan, nowMs)

        assertEquals(FaceKind.PLACEHOLDER, face.kind)
    }

    @Test
    fun `instant before validity window renders placeholder`() {
        val plan = buildTestPlan()
        // Before the plan's validity start
        val nowMs = java.time.Instant.parse("2026-12-04T23:59:59.000Z").toEpochMilli()
        val face = computeFaceState(plan, nowMs)

        assertEquals(FaceKind.PLACEHOLDER, face.kind)
    }

    // ===================================================================
    // G4: Help control. A malformed help number produces no Help face
    //     and no Call action.
    // ===================================================================

    @Test
    fun `malformed help number produces no Help face`() {
        val plan = buildTestPlan(
            help = WatchHelp(emergencyNumber = "not a number!", placeLabel = "Somewhere"),
        )
        val nowMs = java.time.Instant.parse("2026-12-05T09:30:00.000Z").toEpochMilli()
        val face = computeFaceState(plan, nowMs, showHelp = true)

        // Falls through to the normal face, not Help
        assertNotEquals(FaceKind.HELP, face.kind)
        assertNull(face.helpDialUri)
    }

    @Test
    fun `empty help number produces no Help face`() {
        val plan = buildTestPlan(
            help = WatchHelp(emergencyNumber = "", placeLabel = "Somewhere"),
        )
        val nowMs = java.time.Instant.parse("2026-12-05T09:30:00.000Z").toEpochMilli()
        val face = computeFaceState(plan, nowMs, showHelp = true)

        assertNotEquals(FaceKind.HELP, face.kind)
    }

    @Test
    fun `null help produces no Help face`() {
        val plan = buildTestPlan(help = null)
        val nowMs = java.time.Instant.parse("2026-12-05T09:30:00.000Z").toEpochMilli()
        val face = computeFaceState(plan, nowMs, showHelp = true)

        assertNotEquals(FaceKind.HELP, face.kind)
    }

    @Test
    fun `help number with letters is refused`() {
        val result = sanitizeHelp("1-800-HELP-ME", "Test")
        assertNull(result)
    }

    @Test
    fun `help number too long is refused`() {
        val result = sanitizeHelp("+1234567890123456789012345", "Test")
        assertNull(result)
    }

    @Test
    fun `help with empty place is refused`() {
        val result = sanitizeHelp("112", "")
        assertNull(result)
    }

    @Test
    fun `valid help number is accepted`() {
        val result = sanitizeHelp("112", "Portugal")
        assertNotNull(result)
        assertEquals("112", result!!.emergencyNumber)
        assertEquals("Portugal", result.placeLabel)
    }

    @Test
    fun `help number with separators is accepted`() {
        val result = sanitizeHelp("+1 (555) 123-4567", "United States")
        assertNotNull(result)
        assertEquals("+1 (555) 123-4567", result!!.emergencyNumber)
    }

    // ===================================================================
    // Additional: complication text strings match point 8 copy
    // ===================================================================

    @Test
    fun `complication short text for before phase`() {
        val plan = buildTestPlan()
        val frame = plan.frames.first { it.phase == "before" }
        val nowMs = java.time.Instant.parse("2026-12-05T08:00:00.000Z").toEpochMilli()
        val text = complicationShortText(frame, plan, nowMs)
        assertTrue(text.endsWith("min"))
    }

    @Test
    fun `complication short text for leave is Go`() {
        val plan = buildTestPlan()
        val frame = plan.frames.first { it.phase == "leave" }
        val nowMs = java.time.Instant.parse("2026-12-05T09:00:00.000Z").toEpochMilli()
        val text = complicationShortText(frame, plan, nowMs)
        assertEquals("Go", text)
    }

    @Test
    fun `complication short text for done is Done`() {
        val plan = buildTestPlan()
        val frame = plan.frames.first { it.phase == "done" }
        val nowMs = java.time.Instant.parse("2026-12-05T14:00:00.000Z").toEpochMilli()
        val text = complicationShortText(frame, plan, nowMs)
        assertEquals("Done", text)
    }

    @Test
    fun `complication long text for before phase`() {
        val plan = buildTestPlan()
        val frame = plan.frames.first { it.phase == "before" }
        val nowMs = java.time.Instant.parse("2026-12-05T08:00:00.000Z").toEpochMilli()
        val text = complicationLongText(frame, plan, nowMs)
        // "[Block title] · [time] · in [X] min"
        assertTrue(text.contains("Bel\u00E9m Tower"))
        assertTrue(text.contains("\u00B7"))
        assertTrue(text.contains("in"))
    }

    @Test
    fun `complication short text for placeholder with trip title`() {
        val plan = buildTestPlan()
        val text = complicationShortText(null, plan, System.currentTimeMillis())
        assertEquals("Lisbon", text) // Truncated to 7 chars
    }

    @Test
    fun `complication short text for placeholder with no plan`() {
        val text = complicationShortText(null, null, System.currentTimeMillis())
        assertEquals("", text)
    }

    @Test
    fun `complication ranged value for done is 1`() {
        val plan = buildTestPlan()
        val frame = plan.frames.first { it.phase == "done" }
        val nowMs = java.time.Instant.parse("2026-12-05T14:00:00.000Z").toEpochMilli()
        val value = complicationRangedValue(frame, nowMs)
        assertEquals(1f, value, 0.01f)
    }

    @Test
    fun `complication ranged value for placeholder is 0`() {
        val value = complicationRangedValue(null, System.currentTimeMillis())
        assertEquals(0f, value, 0.01f)
    }

    // ===================================================================
    // watchFaceAt reimplementation correctness
    // ===================================================================

    @Test
    fun `watchFaceAt returns correct phase for each instant`() {
        val plan = buildTestPlan()
        val before = watchFaceAt(plan, java.time.Instant.parse("2026-12-05T08:00:00.000Z").toEpochMilli())
        assertEquals("before", before?.phase)

        val leave = watchFaceAt(plan, java.time.Instant.parse("2026-12-05T09:00:00.000Z").toEpochMilli())
        assertEquals("leave", leave?.phase)

        val now = watchFaceAt(plan, java.time.Instant.parse("2026-12-05T09:30:00.000Z").toEpochMilli())
        assertEquals("now", now?.phase)

        val between = watchFaceAt(plan, java.time.Instant.parse("2026-12-05T10:25:00.000Z").toEpochMilli())
        assertEquals("between", between?.phase)

        val done = watchFaceAt(plan, java.time.Instant.parse("2026-12-05T14:00:00.000Z").toEpochMilli())
        assertEquals("done", done?.phase)
    }

    @Test
    fun `watchFaceAt returns null for wrong version`() {
        val plan = buildTestPlan().copy(version = 99)
        assertNull(watchFaceAt(plan, System.currentTimeMillis()))
    }

    @Test
    fun `watchFaceAt returns null outside validity window`() {
        val plan = buildTestPlan()
        val before = java.time.Instant.parse("2026-12-04T12:00:00.000Z").toEpochMilli()
        val after = java.time.Instant.parse("2026-12-07T12:00:00.000Z").toEpochMilli()
        assertNull(watchFaceAt(plan, before))
        assertNull(watchFaceAt(plan, after))
    }

    // ===================================================================
    // Reduce Motion helper
    // ===================================================================

    // (isReduceMotionOn requires a Context, tested on device via DC)

    // ===================================================================

    @Test
    fun `hasValidHelp returns true for valid help`() {
        val plan = buildTestPlan()
        assertTrue(hasValidHelp(plan))
    }

    @Test
    fun `hasValidHelp returns false for null plan`() {
        assertFalse(hasValidHelp(null))
    }

    @Test
    fun `hasValidHelp returns false for malformed help`() {
        val plan = buildTestPlan(
            help = WatchHelp(emergencyNumber = "abc", placeLabel = "Test"),
        )
        assertFalse(hasValidHelp(plan))
    }
}
