package com.improvitinerary.wear

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * Kotlin mirror of the WatchPlan types in src/core/watch.ts,
 * field for field, nothing more. The serializer uses
 * ignoreUnknownKeys so a plan carrying a field this build does
 * not know does not crash the watch. The model declares no field
 * outside the carried contract: no notes, no costAmount, no
 * confirmationCode, and nothing from the Item model beyond what
 * the carried WatchPlan already carries. The payload is an
 * allowlist and fails closed; this Kotlin model is the second
 * wall of that allowlist, not a widening of it.
 *
 * BUILD NOTE: this file has NOT been compiled.
 */

val watchPlanJson: Json = Json { ignoreUnknownKeys = true }

@Serializable
data class WatchBlock(
    val title: String,
    val kind: String,
    val timeLabel: String,
    val startUtc: String,
    val endUtc: String? = null,
)

@Serializable
data class WatchFrame(
    val fromUtc: String,
    val untilUtc: String,
    val phase: String,
    val current: WatchBlock? = null,
    val next: WatchBlock? = null,
    val targetUtc: String? = null,
    val targetKind: String? = null,
    val blocksLeft: Int,
)

@Serializable
data class WatchHelp(
    val emergencyNumber: String,
    val placeLabel: String,
)

@Serializable
data class WatchPlan(
    val version: Int,
    val generatedAtUtc: String,
    val state: String,
    val tripTitle: String,
    val dayLabel: String,
    val dateISO: String,
    val validFromUtc: String,
    val validUntilUtc: String,
    val frames: List<WatchFrame>,
    val help: WatchHelp? = null,
)

/**
 * The follow state shape, mirroring the Follow interface in
 * src/core/navigation.ts field for field: what
 * src/services/watch-bridge.ts publishes at /improv/watch-follow.
 * Stored as a string; parsed the same way.
 */
@Serializable
data class Follow(
    val stepIndex: Int,
    val toStepM: Double,
    val remainingM: Double,
    val offRouteM: Double,
    val arrived: Boolean,
)

/** Parse a JSON string into a WatchPlan, or null on any failure. */
fun parseWatchPlan(json: String): WatchPlan? {
    return try {
        watchPlanJson.decodeFromString<WatchPlan>(json)
    } catch (_: Exception) {
        null
    }
}

/** Parse a JSON string into a Follow, or null on any failure. */
fun parseFollow(json: String): Follow? {
    return try {
        watchPlanJson.decodeFromString<Follow>(json)
    } catch (_: Exception) {
        null
    }
}
