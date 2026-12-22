package com.improvitinerary.wear

import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.support.wearable.complications.ComplicationData
import android.support.wearable.complications.ComplicationText
import java.time.Instant
import java.util.concurrent.TimeUnit

// ---------------------------------------------------------------------------
// ComplicationDataFactory: builds ComplicationData for a frame.
//
// BUILD NOTE: uncompiled. Written against the Wearable Support Library
// complications API. The compile proof is the Codemagic workflow.
//
// Complications use ComplicationText.TimeDifferenceBuilder with the
// frame's targetUtc as the reference instant, so they tick live on
// the watch face with no app running, on every Wear OS 3+ device.
// The complication timeline carries one entry per frame boundary,
// like the tile's.
//
// Compile fix (build 28 point 1): the original code imported
// TimeDifferenceBuilder and TimeDifferenceStyle as top-level classes
// in android.support.wearable.complications. They do not exist at
// that path. In com.google.android.support:wearable:2.9.0 the
// builder is ComplicationText.TimeDifferenceBuilder (a nested class
// of ComplicationText) and the style constants are int constants on
// ComplicationText itself (e.g. DIFFERENCE_STYLE_SHORT_SINGLE_UNIT).
// ---------------------------------------------------------------------------

object ComplicationDataFactory {

    /**
     * Build SHORT_TEXT complication data for a frame.
     * "[X] min" or "Go" on the leave frame, or "Done" on the done frame.
     * On the placeholder, shows the trip title if known, otherwise empty.
     */
    fun buildShortText(
        context: Context,
        frame: WatchFrame?,
        plan: WatchPlan?,
    ): ComplicationData {
        val builder = ComplicationData.Builder(ComplicationData.TYPE_SHORT_TEXT)
        val tapIntent = buildTapIntent(context)
        if (tapIntent != null) builder.setTapAction(tapIntent)

        if (frame == null) {
            // Placeholder
            val text = plan?.tripTitle?.takeIf { it.isNotBlank() }?.take(7)?.trimEnd() ?: ""
            builder.setShortText(ComplicationText.plainText(text))
            return builder.build()
        }

        when (frame.phase) {
            "leave" -> {
                builder.setShortText(ComplicationText.plainText("Go"))
            }
            "done" -> {
                builder.setShortText(ComplicationText.plainText("Done"))
            }
            else -> {
                val targetMs = frame.targetUtc?.let { parseMs(it) }
                if (targetMs != null) {
                    // Use TimeDifference so the complication ticks live
                    val timeDiffText = ComplicationText.TimeDifferenceBuilder()
                        .setReferencePeriodEnd(targetMs)
                        .setStyle(ComplicationText.DIFFERENCE_STYLE_SHORT_SINGLE_UNIT)
                        .setSurroundingText("^1")
                        .build()
                    builder.setShortText(timeDiffText)
                } else {
                    builder.setShortText(ComplicationText.plainText("0 min"))
                }
            }
        }

        return builder.build()
    }

    /**
     * Build LONG_TEXT complication data for a frame.
     * "[Block title] · [time] · in [X] min" (the rectangular complication).
     */
    fun buildLongText(
        context: Context,
        frame: WatchFrame?,
        plan: WatchPlan?,
    ): ComplicationData {
        val builder = ComplicationData.Builder(ComplicationData.TYPE_LONG_TEXT)
        val tapIntent = buildTapIntent(context)
        if (tapIntent != null) builder.setTapAction(tapIntent)

        if (frame == null) {
            val text = plan?.tripTitle?.takeIf { it.isNotBlank() } ?: ""
            builder.setLongText(ComplicationText.plainText(text))
            return builder.build()
        }

        val text = when (frame.phase) {
            "leave" -> {
                val block = frame.next
                if (block != null) "${block.title} \u00B7 ${block.timeLabel} \u00B7 Go"
                else "Time to leave"
            }
            "done" -> "Nothing left today"
            "now" -> {
                val block = frame.current
                val targetMs = frame.targetUtc?.let { parseMs(it) }
                if (block != null && targetMs != null) {
                    val timeDiffText = ComplicationText.TimeDifferenceBuilder()
                        .setReferencePeriodEnd(targetMs)
                        .setStyle(ComplicationText.DIFFERENCE_STYLE_SHORT_SINGLE_UNIT)
                        .setSurroundingText("${block.title} \u00B7 ${block.timeLabel} \u00B7 ^1 left")
                        .build()
                    builder.setLongText(timeDiffText)
                    return builder.build()
                }
                block?.let { "${it.title} \u00B7 ${it.timeLabel}" } ?: "Now"
            }
            else -> {
                // before, between
                val block = frame.next
                val targetMs = frame.targetUtc?.let { parseMs(it) }
                if (block != null && targetMs != null) {
                    val timeDiffText = ComplicationText.TimeDifferenceBuilder()
                        .setReferencePeriodEnd(targetMs)
                        .setStyle(ComplicationText.DIFFERENCE_STYLE_SHORT_SINGLE_UNIT)
                        .setSurroundingText("${block.title} \u00B7 ${block.timeLabel} \u00B7 in ^1")
                        .build()
                    builder.setLongText(timeDiffText)
                    return builder.build()
                }
                block?.let { "${it.title} \u00B7 ${it.timeLabel}" } ?: ""
            }
        }

        builder.setLongText(ComplicationText.plainText(text))
        return builder.build()
    }

    /**
     * Build RANGED_VALUE complication data for a frame.
     * The ring progress from 0.0 to 1.0 with the countdown as short text.
     */
    fun buildRangedValue(
        context: Context,
        frame: WatchFrame?,
        plan: WatchPlan?,
        nowMs: Long,
    ): ComplicationData {
        val builder = ComplicationData.Builder(ComplicationData.TYPE_RANGED_VALUE)
        val tapIntent = buildTapIntent(context)
        if (tapIntent != null) builder.setTapAction(tapIntent)

        builder.setMinValue(0f)
        builder.setMaxValue(1f)

        if (frame == null) {
            builder.setValue(0f)
            val text = plan?.tripTitle?.takeIf { it.isNotBlank() }?.take(7)?.trimEnd() ?: ""
            builder.setShortText(ComplicationText.plainText(text))
            return builder.build()
        }

        val progress = complicationRangedValue(frame, nowMs)
        builder.setValue(progress)

        // Short text inside the ring
        when (frame.phase) {
            "leave" -> builder.setShortText(ComplicationText.plainText("Go"))
            "done" -> builder.setShortText(ComplicationText.plainText("Done"))
            else -> {
                val targetMs = frame.targetUtc?.let { parseMs(it) }
                if (targetMs != null) {
                    val timeDiffText = ComplicationText.TimeDifferenceBuilder()
                        .setReferencePeriodEnd(targetMs)
                        .setStyle(ComplicationText.DIFFERENCE_STYLE_SHORT_SINGLE_UNIT)
                        .setSurroundingText("^1")
                        .build()
                    builder.setShortText(timeDiffText)
                } else {
                    builder.setShortText(ComplicationText.plainText("0 min"))
                }
            }
        }

        return builder.build()
    }

    // -- Helpers -------------------------------------------------------------

    private fun parseMs(iso: String): Long? {
        return try {
            Instant.parse(iso).toEpochMilli()
        } catch (_: Exception) {
            null
        }
    }

    private fun buildTapIntent(context: Context): PendingIntent? {
        return try {
            val intent = Intent(context, WearMainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            PendingIntent.getActivity(
                context, 0, intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        } catch (_: Exception) {
            null
        }
    }
}
