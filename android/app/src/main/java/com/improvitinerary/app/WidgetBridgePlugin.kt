package com.improvitinerary.app

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File

/**
 * WidgetBridge: the web layer's nudge to the home screen widget
 * (src/services/widget-bridge.ts). The glance payload itself is
 * written by the web layer through the Capacitor Filesystem Data
 * directory; this plugin exists because the web layer cannot, on
 * its own, make the widget re-read that file between its 30
 * minute update ticks, and cannot delete the widget's copy on
 * sign out from inside the same breath.
 *
 * Methods mirror the TypeScript side:
 *   publish({json}) -> { written } rewrites glance.json in the
 *     app's internal files directory (the same file the Filesystem
 *     write lands in, so both writes agree) and asks the provider
 *     to refresh now.
 *   clear() deletes glance.json and refreshes, so a sign out
 *     takes the previous account's trip off the home screen at
 *     once rather than at the next tick.
 *
 * BUILD NOTE (Dec 3, 2026): this file has NOT been compiled. This
 * environment has no Java and no Android SDK, the same limit the
 * other app local plugins recorded. It follows the
 * OnDeviceAIPlugin and BundledModelAIPlugin patterns in this
 * package and is registered in MainActivity; it must be built
 * with the Android toolchain before it can be trusted.
 */
@CapacitorPlugin(name = "WidgetBridge")
class WidgetBridgePlugin : Plugin() {

    @PluginMethod
    fun publish(call: PluginCall) {
        val json = call.getString("json")
        var written = false
        if (json != null) {
            try {
                File(context.filesDir, "glance.json").writeText(json)
                written = true
            } catch (e: Exception) {
                // The bridge contract is best effort: the web
                // layer's own Filesystem write may still have
                // landed, and the widget re-reads on its cadence
                // either way.
                written = false
            }
        }
        GlanceWidgetProvider.requestRefresh(context)
        val result = JSObject()
        result.put("written", written)
        call.resolve(result)
    }

    @PluginMethod
    fun clear(call: PluginCall) {
        try {
            File(context.filesDir, "glance.json").delete()
        } catch (e: Exception) {
            // Best effort, as above: a file that cannot be
            // deleted still fails the provider's date gate once
            // its day passes.
        }
        GlanceWidgetProvider.requestRefresh(context)
        call.resolve()
    }
}
