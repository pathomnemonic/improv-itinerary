package com.improvitinerary.wear

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

/**
 * Plays the haptic language from src/core/haptic-language.ts as
 * VibrationEffect.createWaveform through the watch's Vibrator
 * system service.
 *
 * Durations come from the TypeScript BUZZ_MS values:
 *   light  8 ms, medium 16 ms, heavy 30 ms
 * Amplitudes: light 64, medium 128, heavy 255.
 *
 * An unknown name falls back to the tick pattern, never to
 * silence and never to warning.
 *
 * BUILD NOTE: this file has NOT been compiled.
 */
object HapticPlayer {

    // Each pattern is an array of (duration, amplitude) pairs,
    // interleaved with pauses. The waveform timings array alternates
    // [buzz, pause, buzz, pause, ...] and the amplitudes array
    // matches: amplitude during a buzz, 0 during a pause.

    data class HapticPattern(
        val timings: LongArray,
        val amplitudes: IntArray,
    )

    // The eight words, mirroring HAPTIC_LANGUAGE exactly.
    val patterns: Map<String, HapticPattern> = mapOf(
        "tick" to buildPattern(
            Step(8, 64)
        ),
        "done" to buildPattern(
            Step(16, 128)
        ),
        "warning" to buildPattern(
            Step(30, 255),
            Pause(110),
            Step(30, 255)
        ),
        "arrival" to buildPattern(
            Step(8, 64),
            Pause(90),
            Step(8, 64),
            Pause(90),
            Step(16, 128)
        ),
        "leaveNow" to buildPattern(
            Step(30, 255),
            Pause(140),
            Step(30, 255),
            Pause(140),
            Step(30, 255)
        ),
        "turnLeft" to buildPattern(
            Step(16, 128),
            Pause(320),
            Step(16, 128)
        ),
        "turnRight" to buildPattern(
            Step(8, 64),
            Pause(70),
            Step(8, 64),
            Pause(70),
            Step(8, 64)
        ),
        "turnAround" to buildPattern(
            Step(8, 64),
            Pause(100),
            Step(16, 128),
            Pause(100),
            Step(30, 255)
        ),
    )

    private data class Step(val durationMs: Long, val amplitude: Int)
    private data class Pause(val durationMs: Long)

    private fun buildPattern(vararg segments: Any): HapticPattern {
        val timings = mutableListOf<Long>()
        val amplitudes = mutableListOf<Int>()
        for (s in segments) {
            when (s) {
                is Step -> {
                    timings.add(s.durationMs)
                    amplitudes.add(s.amplitude)
                }
                is Pause -> {
                    timings.add(s.durationMs)
                    amplitudes.add(0)
                }
            }
        }
        return HapticPattern(timings.toLongArray(), amplitudes.toIntArray())
    }

    /** Look up a pattern by name, falling back to tick for unknowns. */
    fun patternFor(name: String): HapticPattern {
        return patterns[name] ?: patterns["tick"]!!
    }

    /** Play the named haptic word on the device vibrator. */
    fun play(context: Context, name: String) {
        val pattern = patternFor(name)
        val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val manager = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
            manager.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        }
        val effect = VibrationEffect.createWaveform(pattern.timings, pattern.amplitudes, -1)
        vibrator.vibrate(effect)
    }
}
