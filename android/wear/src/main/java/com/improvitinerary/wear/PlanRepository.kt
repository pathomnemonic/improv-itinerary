package com.improvitinerary.wear

import android.content.Context
import android.content.SharedPreferences

/**
 * Thin persistence wrapper over SharedPreferences for the watch
 * plan and follow state. Stores raw JSON strings; parsing lives
 * with the model. Returns parsed values or null.
 *
 * BUILD NOTE: this file has NOT been compiled.
 */
class PlanRepository(context: Context) {

    private val prefs: SharedPreferences =
        context.getSharedPreferences("improv_wear_prefs", Context.MODE_PRIVATE)

    companion object {
        private const val KEY_PLAN = "watch_plan_json"
        private const val KEY_FOLLOW = "watch_follow_json"
    }

    fun savePlan(json: String) {
        prefs.edit().putString(KEY_PLAN, json).apply()
    }

    fun readPlan(): WatchPlan? {
        val raw = prefs.getString(KEY_PLAN, null) ?: return null
        return parseWatchPlan(raw)
    }

    fun clearPlan() {
        prefs.edit().remove(KEY_PLAN).apply()
    }

    fun saveFollow(json: String) {
        prefs.edit().putString(KEY_FOLLOW, json).apply()
    }

    fun readFollow(): Follow? {
        val raw = prefs.getString(KEY_FOLLOW, null) ?: return null
        return parseFollow(raw)
    }

    fun clearFollow() {
        prefs.edit().remove(KEY_FOLLOW).apply()
    }
}
