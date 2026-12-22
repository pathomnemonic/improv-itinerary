package com.improvitinerary.app

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.util.Calendar

@CapacitorPlugin(name = "MotionBridge")
class MotionBridgePlugin : Plugin() {

    private var sensorManager: SensorManager? = null
    private var orientationListener: SensorEventListener? = null
    private val rotationMatrix = FloatArray(9)
    private val orientationAngles = FloatArray(3)

    override fun load() {
        sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
    }

    @PluginMethod
    fun startOrientation(call: PluginCall) {
        val manager = sensorManager ?: run {
            call.resolve()
            return
        }
        val rotationSensor = manager.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR) ?: run {
            call.resolve()
            return
        }
        val listener = object : SensorEventListener {
            override fun onSensorChanged(event: SensorEvent) {
                SensorManager.getRotationMatrixFromVector(rotationMatrix, event.values)
                SensorManager.getOrientation(rotationMatrix, orientationAngles)
                val alpha = Math.toDegrees(orientationAngles[0].toDouble())
                val beta = Math.toDegrees(orientationAngles[1].toDouble())
                val gamma = Math.toDegrees(orientationAngles[2].toDouble())
                val data = JSObject()
                data.put("alpha", alpha)
                data.put("beta", beta)
                data.put("gamma", gamma)
                data.put("absolute", true)
                notifyListeners("orientation", data)
            }

            override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
        }
        orientationListener = listener
        manager.registerListener(listener, rotationSensor, SensorManager.SENSOR_DELAY_UI)
        call.resolve()
    }

    @PluginMethod
    fun stopOrientation(call: PluginCall) {
        orientationListener?.let { sensorManager?.unregisterListener(it) }
        orientationListener = null
        call.resolve()
    }

    @PluginMethod
    fun stepsToday(call: PluginCall) {
        val manager = sensorManager ?: run {
            val result = JSObject()
            result.put("steps", JSObject.NULL)
            call.resolve(result)
            return
        }
        val stepSensor = manager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) ?: run {
            val result = JSObject()
            result.put("steps", JSObject.NULL)
            call.resolve(result)
            return
        }
        val listener = object : SensorEventListener {
            override fun onSensorChanged(event: SensorEvent) {
                manager.unregisterListener(this)
                val result = JSObject()
                val steps = stepsSinceMidnight(event.values[0].toInt())
                if (steps == null) {
                    result.put("steps", JSObject.NULL)
                } else {
                    result.put("steps", steps)
                }
                call.resolve(result)
            }

            override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
        }
        manager.registerListener(listener, stepSensor, SensorManager.SENSOR_DELAY_FASTEST)
    }

    // The device erase (src/services/wipe-device.ts) clears the stored
    // baseline through here: the prefs file is this plugin's own, in a
    // directory no other layer can reach, so without this method the
    // baseline and its day stamp would survive the erase.
    @PluginMethod
    fun clearStepBaseline(call: PluginCall) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply()
        call.resolve()
    }

    // The step counter sensor counts from the last reboot, not from
    // midnight, so a stored baseline stands in for the start of the
    // day (settlement repair: as delivered, the plugin returned the
    // raw since reboot count, which the port would have presented as
    // today's steps). The first read of a day stores the current
    // count as that day's baseline and answers null: no honest count
    // exists yet. Later reads the same day answer the count since
    // the baseline. A count below the baseline means the counter
    // reset (a reboot): a fresh baseline is stored and the answer is
    // null rather than a wrong number. The recorded limit: a day's
    // count starts at its first read, so steps walked between
    // midnight and that first read are not in it.
    private fun stepsSinceMidnight(current: Int): Int? {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val today = dayStamp()
        val baselineDay = prefs.getString(KEY_BASELINE_DAY, null)
        val baseline = prefs.getInt(KEY_BASELINE_VALUE, 0)
        if (baselineDay != today || current < baseline) {
            prefs.edit()
                .putString(KEY_BASELINE_DAY, today)
                .putInt(KEY_BASELINE_VALUE, current)
                .apply()
            return null
        }
        return current - baseline
    }

    private fun dayStamp(): String {
        val cal = Calendar.getInstance()
        return "%04d-%02d-%02d".format(
            cal.get(Calendar.YEAR),
            cal.get(Calendar.MONTH) + 1,
            cal.get(Calendar.DAY_OF_MONTH)
        )
    }

    companion object {
        private const val PREFS_NAME = "improv-motion"
        private const val KEY_BASELINE_DAY = "stepsBaselineDay"
        private const val KEY_BASELINE_VALUE = "stepsBaselineValue"
    }
}
