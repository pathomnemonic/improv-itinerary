package com.improvitinerary.wear

import android.content.Context
import android.content.Intent
import android.provider.Settings
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.roundToLong

// ---------------------------------------------------------------------------
// FaceRenderer: the shared rendering for the Tile and the Activity.
//
// Every face the design specifies (Next, Now, Leave, Done, Help,
// Placeholder) is built here as a data object (FaceState) so the Tile
// can lay it out in Tiles layout builders and the Activity can draw
// it with Compose, both from the same source of truth.
//
// BUILD NOTE: uncompiled. Written against the carried source and the
// Wear OS / Tiles / Compose APIs. The compile proof is the Codemagic
// workflow.
// ---------------------------------------------------------------------------

// -- Color tokens, word for word from the mockup (docs/watch/faces.html) ----

object FaceColors {
    const val GROUND = 0xFF071C24.toInt()
    const val AMBER = 0xFFFFB84D.toInt()
    const val LEAF = 0xFF8FD19E.toInt()
    const val CORAL = 0xFFB73A28.toInt()
    const val INK = 0xFFF3E9D2.toInt()
    const val MUTED = 0xFFC9BA97.toInt()
    const val AMBER_INK = 0xFF241A08.toInt()
    const val TRACK = 0xFF1D4A57.toInt()
}

// -- The sanitizeHelp rule, mirrored from src/core/watch.ts ------------------
// The TypeScript rule (line 535-545 of the carried watch.ts):
//   if (!/^[0-9+*#][0-9 +*#()-]{1,18}$/.test(number)) return null;
//   if (!place) return null;
// A malformed number means no Help face and no Call button, never a
// best guess number.

data class SanitizedHelp(val emergencyNumber: String, val placeLabel: String)

/**
 * Mirror of sanitizeHelp in src/core/watch.ts. A help card survives
 * only with a dialable number in the shape the TypeScript accepts,
 * and the place label is trimmed text. A malformed number returns null.
 */
fun sanitizeHelp(number: String?, place: String?): SanitizedHelp? {
    val num = (number ?: "").trim()
    val pl = (place ?: "").trim().replace(Regex("\\s+"), " ")
    // Same regex as the TypeScript: starts with [0-9+*#], then 1-18
    // characters of [0-9 +*#()-].
    val pattern = Regex("^[0-9+*#][0-9 +*#()\\-]{1,18}$")
    if (!pattern.matches(num)) return null
    if (pl.isEmpty()) return null
    val cleanPlace = if (pl.length <= 32) pl else pl.take(31).trimEnd() + "\u2026"
    return SanitizedHelp(emergencyNumber = num, placeLabel = cleanPlace)
}

// -- WatchPlan JSON model ---------------------------------------------------
// The model (WatchBlock, WatchFrame, WatchHelp, WatchPlan) is NOT
// redeclared here: it lives in WatchPlanModel.kt (slice 2), the
// kotlinx.serialization mirror of src/core/watch.ts that
// PlanRepository deserializes. (Settlement repair: as delivered,
// this file redeclared all four classes in the same package, which
// does not compile beside WatchPlanModel.kt.)

// -- watchFaceAt reimplementation (mirrors src/core/watch.ts) ----------------

private fun parseUtcMs(iso: String): Long? {
    return try {
        java.time.Instant.parse(iso).toEpochMilli()
    } catch (_: Exception) {
        null
    }
}

/**
 * The freshness gate and the frame lookup, reimplemented from the
 * TypeScript watchFaceAt. Returns null for the placeholder face.
 *
 * Slice 2: this is the single surviving implementation. The
 * duplicate in WatchFaceEngine has been removed; every caller
 * (Activity, Tile, complication service) reaches this function.
 */
fun watchFaceAt(plan: WatchPlan?, nowMs: Long): WatchFrame? {
    if (plan == null || plan.version != 1) return null
    val from = parseUtcMs(plan.validFromUtc) ?: return null
    val until = parseUtcMs(plan.validUntilUtc) ?: return null
    if (nowMs < from || nowMs >= until) return null
    for (f in plan.frames) {
        val fFrom = parseUtcMs(f.fromUtc) ?: continue
        val fUntil = parseUtcMs(f.untilUtc) ?: continue
        if (nowMs >= fFrom && nowMs < fUntil) return f
    }
    return null
}

// -- Face state: the pure data for every screen --------------------------

/** Which face the renderer should draw. */
enum class FaceKind {
    NEXT,       // phases before, between
    NOW,        // phase now
    LEAVE,      // phase leave
    DONE,       // phase done
    HELP,       // the help card
    PLACEHOLDER // no plan, stale plan, upcoming, missing-day
}

/**
 * The complete, computed state for one watch screen. The Tile and the
 * Activity both consume this, drawing it in their own way.
 */
data class FaceState(
    val kind: FaceKind,
    // Ring
    val ringProgress: Float,       // 0.0 to 1.0
    val ringColorArgb: Int,
    val trackColorArgb: Int,
    // Countdown
    val countdownMinutes: Long?,   // null when nothing to count
    val countdownLabel: String,    // "40 min to go", "55 min left", etc.
    // Texts
    val headline: String,          // the block title or "Time to leave" etc.
    val blockTitle: String = "",   // the block title a face carries beside its headline (the Leave face)
    val subline: String,           // "starts 9:20 AM" or ""
    val thenLine: String?,         // "Then Pastéis · 12:30 PM" or null
    val dayLabel: String,          // "Day 2 of 9" or ""
    // Colors
    val backgroundArgb: Int,
    val textArgb: Int,
    val mutedTextArgb: Int,
    // Help
    val helpNumber: String?,       // the emergency number, large
    val helpPlace: String?,        // "Emergency, Portugal"
    val helpDialUri: String?,      // ACTION_DIAL uri ("tel:..."), as a string so this file stays plain JVM testable
    // Leave
    val showGotItButton: Boolean,
    // Placeholder
    val placeholderTitle: String?,  // the trip title if known
    val placeholderMessage: String, // "Open Improv Itinerary on your phone"
    // Done
    val showCheckmark: Boolean,
)

/**
 * Compute the face state from a plan and the current instant.
 * This is the single function both the Tile and the Activity call.
 *
 * @param plan     The deserialized WatchPlan, or null.
 * @param nowMs    The current instant in epoch millis.
 * @param showHelp When true, render the Help face instead of the
 *                 current phase face. The Tile sets this from the
 *                 "Help" tap region; the Activity sets it from long
 *                 press.
 * @param gotItDismissed When true for the current leave frame, the
 *                       leave face dims (the frame still advances on
 *                       its own when its window ends).
 */
fun computeFaceState(
    plan: WatchPlan?,
    nowMs: Long,
    showHelp: Boolean = false,
    gotItDismissed: Boolean = false,
): FaceState {
    // -- Help face --
    if (showHelp && plan?.help != null) {
        val h = plan.help
        val sanitized = sanitizeHelp(h.emergencyNumber, h.placeLabel)
        if (sanitized != null) {
            val dialUri = "tel:" + sanitized.emergencyNumber.replace(" ", "")
            return FaceState(
                kind = FaceKind.HELP,
                ringProgress = 0f,
                ringColorArgb = FaceColors.TRACK,
                trackColorArgb = FaceColors.TRACK,
                countdownMinutes = null,
                countdownLabel = "",
                headline = sanitized.emergencyNumber,
                subline = sanitized.placeLabel,
                thenLine = null,
                dayLabel = plan.dayLabel,
                backgroundArgb = FaceColors.GROUND,
                textArgb = FaceColors.INK,
                mutedTextArgb = FaceColors.MUTED,
                helpNumber = sanitized.emergencyNumber,
                helpPlace = sanitized.placeLabel,
                helpDialUri = dialUri,
                showGotItButton = false,
                placeholderTitle = null,
                placeholderMessage = "",
                showCheckmark = false,
            )
        }
        // Malformed number: fall through to the normal face, no Help.
    }

    // -- Placeholder --
    val frame = watchFaceAt(plan, nowMs)
    if (frame == null) {
        return FaceState(
            kind = FaceKind.PLACEHOLDER,
            ringProgress = 0f,
            ringColorArgb = FaceColors.TRACK,
            trackColorArgb = FaceColors.TRACK,
            countdownMinutes = null,
            countdownLabel = "",
            headline = "",
            subline = "",
            thenLine = null,
            dayLabel = "",
            backgroundArgb = FaceColors.GROUND,
            textArgb = FaceColors.MUTED,
            mutedTextArgb = FaceColors.MUTED,
            helpNumber = null,
            helpPlace = null,
            helpDialUri = null,
            showGotItButton = false,
            placeholderTitle = plan?.tripTitle?.takeIf { it.isNotBlank() },
            placeholderMessage = "Open Improv Itinerary on your phone",
            showCheckmark = false,
        )
    }

    val dayLabel = plan?.dayLabel ?: ""

    // Countdown minutes from targetUtc
    val targetMs = frame.targetUtc?.let { parseUtcMs(it) }
    val countdownMin = if (targetMs != null && targetMs > nowMs) {
        ((targetMs - nowMs) / 60_000.0).roundToLong()
    } else null

    return when (frame.phase) {
        "before", "between" -> {
            // Next face: amber ring filling toward full
            val progress = computeRingProgress(frame, nowMs, filling = true)
            FaceState(
                kind = FaceKind.NEXT,
                ringProgress = progress,
                ringColorArgb = FaceColors.AMBER,
                trackColorArgb = FaceColors.TRACK,
                countdownMinutes = countdownMin,
                countdownLabel = "${countdownMin ?: 0} min to go",
                headline = frame.next?.title ?: "Free",
                blockTitle = frame.next?.title ?: "Free",
                subline = frame.next?.let { "starts ${it.timeLabel}" } ?: "",
                thenLine = null,
                dayLabel = dayLabel,
                backgroundArgb = FaceColors.GROUND,
                textArgb = FaceColors.INK,
                mutedTextArgb = FaceColors.MUTED,
                helpNumber = null,
                helpPlace = null,
                helpDialUri = null,
                showGotItButton = false,
                placeholderTitle = null,
                placeholderMessage = "",
                showCheckmark = false,
            )
        }

        "now" -> {
            // Now face: leaf ring draining
            val progress = computeRingProgress(frame, nowMs, filling = false)
            val thenLine = frame.next?.let { "Then ${it.title} \u00B7 ${it.timeLabel}" }
            FaceState(
                kind = FaceKind.NOW,
                ringProgress = progress,
                ringColorArgb = FaceColors.LEAF,
                trackColorArgb = FaceColors.TRACK,
                countdownMinutes = countdownMin,
                countdownLabel = "${countdownMin ?: 0} min left",
                headline = frame.current?.title ?: "Now",
                blockTitle = frame.current?.title ?: "Now",
                subline = "",
                thenLine = thenLine,
                dayLabel = dayLabel,
                backgroundArgb = FaceColors.GROUND,
                textArgb = FaceColors.INK,
                mutedTextArgb = FaceColors.MUTED,
                helpNumber = null,
                helpPlace = null,
                helpDialUri = null,
                showGotItButton = false,
                placeholderTitle = null,
                placeholderMessage = "",
                showCheckmark = false,
            )
        }

        "leave" -> {
            FaceState(
                kind = FaceKind.LEAVE,
                ringProgress = 0f,
                ringColorArgb = FaceColors.AMBER,
                trackColorArgb = FaceColors.AMBER,
                countdownMinutes = countdownMin,
                countdownLabel = if (countdownMin != null) "${countdownMin} min" else "",
                headline = "Time to leave",
                blockTitle = frame.next?.title ?: "",
                subline = frame.next?.let { "starts ${it.timeLabel}" } ?: "",
                thenLine = null,
                dayLabel = dayLabel,
                backgroundArgb = FaceColors.AMBER,
                textArgb = FaceColors.AMBER_INK,
                mutedTextArgb = 0xFF4A3512.toInt(),
                helpNumber = null,
                helpPlace = null,
                helpDialUri = null,
                showGotItButton = !gotItDismissed,
                placeholderTitle = null,
                placeholderMessage = "",
                showCheckmark = false,
            )
        }

        "done" -> {
            FaceState(
                kind = FaceKind.DONE,
                ringProgress = 1f,
                ringColorArgb = FaceColors.LEAF,
                trackColorArgb = FaceColors.TRACK,
                countdownMinutes = null,
                countdownLabel = "",
                headline = "Nothing left today",
                subline = "",
                thenLine = null,
                dayLabel = dayLabel,
                backgroundArgb = FaceColors.GROUND,
                textArgb = FaceColors.INK,
                mutedTextArgb = FaceColors.MUTED,
                helpNumber = null,
                helpPlace = null,
                helpDialUri = null,
                showGotItButton = false,
                placeholderTitle = null,
                placeholderMessage = "",
                showCheckmark = true,
            )
        }

        else -> {
            // Unknown phase: placeholder
            computeFaceState(null, nowMs)
        }
    }
}

/**
 * Ring progress for the Next (filling) and Now (draining) faces.
 *
 * For filling (Next/before/between): progress goes 0 -> 1 as the
 * start approaches. The ring tracks from the frame's window start
 * toward the target.
 *
 * For draining (Now): progress goes 1 -> 0 as the block runs.
 * The ring tracks from the current block's start toward its end.
 */
private fun computeRingProgress(frame: WatchFrame, nowMs: Long, filling: Boolean): Float {
    val fromMs = parseUtcMs(frame.fromUtc) ?: return 0f
    val targetMs = frame.targetUtc?.let { parseUtcMs(it) } ?: return 0f

    if (filling) {
        // Progress from 0 to 1 as nowMs goes from fromMs to targetMs
        if (targetMs <= fromMs) return 1f
        val elapsed = (nowMs - fromMs).toFloat()
        val total = (targetMs - fromMs).toFloat()
        return (elapsed / total).coerceIn(0f, 1f)
    } else {
        // Draining: 1 to 0 as the block runs
        val startMs = frame.current?.let { parseUtcMs(it.startUtc) } ?: fromMs
        if (targetMs <= startMs) return 0f
        val remaining = (targetMs - nowMs).toFloat()
        val total = (targetMs - startMs).toFloat()
        return (remaining / total).coerceIn(0f, 1f)
    }
}

// -- Complication text helpers (point 8 copy) ---------------------------------

/** SHORT_TEXT: "[X] min" or "Go" or "Done". */
fun complicationShortText(frame: WatchFrame?, plan: WatchPlan?, nowMs: Long): String {
    if (frame == null) {
        return plan?.tripTitle?.takeIf { it.isNotBlank() }?.take(7)?.trimEnd() ?: ""
    }
    return when (frame.phase) {
        "leave" -> "Go"
        "done" -> "Done"
        else -> {
            val targetMs = frame.targetUtc?.let { parseUtcMs(it) }
            if (targetMs != null && targetMs > nowMs) {
                val min = ((targetMs - nowMs) / 60_000.0).roundToLong()
                "$min min"
            } else "0 min"
        }
    }
}

/** LONG_TEXT: "[Block title] · [time] · in [X] min". */
fun complicationLongText(frame: WatchFrame?, plan: WatchPlan?, nowMs: Long): String {
    if (frame == null) {
        return plan?.tripTitle?.takeIf { it.isNotBlank() } ?: ""
    }
    return when (frame.phase) {
        "leave" -> {
            val block = frame.next
            if (block != null) "${block.title} \u00B7 ${block.timeLabel} \u00B7 Go"
            else "Time to leave"
        }
        "done" -> "Nothing left today"
        "now" -> {
            val block = frame.current
            val targetMs = frame.targetUtc?.let { parseUtcMs(it) }
            val min = if (targetMs != null && targetMs > nowMs) {
                ((targetMs - nowMs) / 60_000.0).roundToLong()
            } else 0L
            if (block != null) "${block.title} \u00B7 ${block.timeLabel} \u00B7 ${min} min left"
            else "${min} min left"
        }
        else -> {
            val block = frame.next
            val targetMs = frame.targetUtc?.let { parseUtcMs(it) }
            val min = if (targetMs != null && targetMs > nowMs) {
                ((targetMs - nowMs) / 60_000.0).roundToLong()
            } else 0L
            if (block != null) "${block.title} \u00B7 ${block.timeLabel} \u00B7 in ${min} min"
            else "in ${min} min"
        }
    }
}

/** RANGED_VALUE progress for the complication ring, 0.0 to 1.0. */
fun complicationRangedValue(frame: WatchFrame?, nowMs: Long): Float {
    if (frame == null) return 0f
    return when (frame.phase) {
        "done" -> 1f
        "now" -> computeRingProgress(frame, nowMs, filling = false)
        "leave" -> 1f
        else -> computeRingProgress(frame, nowMs, filling = true)
    }
}

/**
 * Whether Reduce Motion is on. Reads ANIMATOR_DURATION_SCALE; when it
 * is zero, ring arcs jump rather than animate.
 */
fun isReduceMotionOn(context: Context): Boolean {
    return try {
        val scale = Settings.Global.getFloat(
            context.contentResolver,
            Settings.Global.ANIMATOR_DURATION_SCALE,
            1.0f
        )
        scale == 0f
    } catch (_: Exception) {
        false
    }
}

/**
 * Whether the plan has a valid Help card (after sanitization).
 * The Tile uses this to decide whether to show the "Help" tap region.
 */
fun hasValidHelp(plan: WatchPlan?): Boolean {
    val h = plan?.help ?: return false
    return sanitizeHelp(h.emergencyNumber, h.placeLabel) != null
}
