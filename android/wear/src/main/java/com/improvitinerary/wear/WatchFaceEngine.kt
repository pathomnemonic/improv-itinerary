package com.improvitinerary.wear

import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

/**
 * Reimplements watchFaceAt from src/core/watch.ts exactly:
 *   - A null plan answers null.
 *   - A plan whose version is not 1 answers null.
 *   - An instant outside [validFromUtc, validUntilUtc) answers null.
 *   - Otherwise the frame whose window [fromUtc, untilUtc) holds
 *     the instant.
 *
 * No time zone logic on the watch: every instant is an absolute
 * UTC time the phone already converted.
 *
 * BUILD NOTE: this file has NOT been compiled.
 */
object WatchFaceEngine {

    private const val WATCH_PLAN_VERSION = 1

    private val isoFormat: SimpleDateFormat
        get() = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }

    private fun parseUtc(iso: String): Long? {
        return try {
            // Handle both "...Z" and ".000Z" forms the TypeScript emits.
            val normalized = if (iso.endsWith("Z") && !iso.contains(".")) {
                iso.replace("Z", ".000Z")
            } else {
                iso
            }
            isoFormat.parse(normalized)?.time
        } catch (_: Exception) {
            null
        }
    }

    /**
     * The freshness gate and the frame lookup every watch reader
     * applies, from the watch's own clock alone.
     */
    fun faceAt(plan: WatchPlan?, nowMs: Long): WatchFrame? {
        if (plan == null || plan.version != WATCH_PLAN_VERSION) return null
        val from = parseUtc(plan.validFromUtc) ?: return null
        val until = parseUtc(plan.validUntilUtc) ?: return null
        if (nowMs < from || nowMs >= until) return null
        for (f in plan.frames) {
            val fFrom = parseUtc(f.fromUtc) ?: continue
            val fUntil = parseUtc(f.untilUtc) ?: continue
            if (nowMs >= fFrom && nowMs < fUntil) return f
        }
        return null
    }
}
