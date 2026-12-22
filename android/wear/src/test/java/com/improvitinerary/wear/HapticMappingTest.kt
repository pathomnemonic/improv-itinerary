package com.improvitinerary.wear

import org.junit.Assert.*
import org.junit.Test

/**
 * Gate G5: asserts every one of the eight haptic names maps to a
 * non-empty pattern, and an unknown string maps to the tick
 * fallback, never to silence.
 *
 * Negative control: no Kotlin haptic map exists at head cabca796.
 *
 * BUILD NOTE: this file has NOT been compiled.
 */
class HapticMappingTest {

    private val allNames = listOf(
        "tick", "done", "warning", "arrival",
        "leaveNow", "turnLeft", "turnRight", "turnAround",
    )

    @Test
    fun everyNameMapsToNonEmptyPattern() {
        for (name in allNames) {
            val pattern = HapticPlayer.patternFor(name)
            assertTrue(
                "Pattern for '$name' must have timings",
                pattern.timings.isNotEmpty(),
            )
            assertTrue(
                "Pattern for '$name' must have amplitudes",
                pattern.amplitudes.isNotEmpty(),
            )
            assertEquals(
                "timings and amplitudes length must match for '$name'",
                pattern.timings.size,
                pattern.amplitudes.size,
            )
        }
    }

    @Test
    fun unknownNameFallsBackToTick() {
        val unknown = HapticPlayer.patternFor("not_a_real_haptic")
        val tick = HapticPlayer.patternFor("tick")
        assertArrayEquals("Unknown name must map to tick", tick.timings, unknown.timings)
        assertArrayEquals("Unknown name must map to tick", tick.amplitudes, unknown.amplitudes)
    }

    @Test
    fun unknownNameNeverMapsToSilence() {
        val unknown = HapticPlayer.patternFor("xyz")
        assertTrue("Unknown must not be silent", unknown.timings.isNotEmpty())
        assertTrue(
            "Unknown must have at least one non-zero amplitude",
            unknown.amplitudes.any { it > 0 },
        )
    }

    @Test
    fun unknownNameNeverMapsToWarning() {
        val unknown = HapticPlayer.patternFor("not_known")
        val warning = HapticPlayer.patternFor("warning")
        // If the unknown happened to map to warning, that would violate the rule.
        val isWarning = unknown.timings.contentEquals(warning.timings) &&
            unknown.amplitudes.contentEquals(warning.amplitudes)
        assertFalse("Unknown name must not fall back to warning", isWarning)
    }

    @Test
    fun exactPatternsMatchSpec() {
        // tick: 8 at 64
        val tick = HapticPlayer.patterns["tick"]!!
        assertArrayEquals(longArrayOf(8), tick.timings)
        assertArrayEquals(intArrayOf(64), tick.amplitudes)

        // done: 16 at 128
        val done = HapticPlayer.patterns["done"]!!
        assertArrayEquals(longArrayOf(16), done.timings)
        assertArrayEquals(intArrayOf(128), done.amplitudes)

        // warning: 30 at 255, 110 pause, 30 at 255
        val warning = HapticPlayer.patterns["warning"]!!
        assertArrayEquals(longArrayOf(30, 110, 30), warning.timings)
        assertArrayEquals(intArrayOf(255, 0, 255), warning.amplitudes)

        // arrival: 8 at 64, 90 pause, 8 at 64, 90 pause, 16 at 128
        val arrival = HapticPlayer.patterns["arrival"]!!
        assertArrayEquals(longArrayOf(8, 90, 8, 90, 16), arrival.timings)
        assertArrayEquals(intArrayOf(64, 0, 64, 0, 128), arrival.amplitudes)

        // leaveNow: 30 at 255, 140 pause, 30 at 255, 140 pause, 30 at 255
        val leaveNow = HapticPlayer.patterns["leaveNow"]!!
        assertArrayEquals(longArrayOf(30, 140, 30, 140, 30), leaveNow.timings)
        assertArrayEquals(intArrayOf(255, 0, 255, 0, 255), leaveNow.amplitudes)

        // turnLeft: 16 at 128, 320 pause, 16 at 128
        val turnLeft = HapticPlayer.patterns["turnLeft"]!!
        assertArrayEquals(longArrayOf(16, 320, 16), turnLeft.timings)
        assertArrayEquals(intArrayOf(128, 0, 128), turnLeft.amplitudes)

        // turnRight: 8 at 64, 70 pause, 8 at 64, 70 pause, 8 at 64
        val turnRight = HapticPlayer.patterns["turnRight"]!!
        assertArrayEquals(longArrayOf(8, 70, 8, 70, 8), turnRight.timings)
        assertArrayEquals(intArrayOf(64, 0, 64, 0, 64), turnRight.amplitudes)

        // turnAround: 8 at 64, 100 pause, 16 at 128, 100 pause, 30 at 255
        val turnAround = HapticPlayer.patterns["turnAround"]!!
        assertArrayEquals(longArrayOf(8, 100, 16, 100, 30), turnAround.timings)
        assertArrayEquals(intArrayOf(64, 0, 128, 0, 255), turnAround.amplitudes)
    }
}
