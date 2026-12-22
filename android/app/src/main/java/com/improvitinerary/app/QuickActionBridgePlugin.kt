package com.improvitinerary.app

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "QuickActionBridge")
class QuickActionBridgePlugin : Plugin() {

    companion object {
        /** The first registered action id, used by the tile service. */
        @Volatile
        var firstActionId: String? = null
            private set

        /** Reference to the active plugin instance for tile callbacks. */
        @Volatile
        var instance: QuickActionBridgePlugin? = null
            private set
    }

    override fun load() {
        instance = this
    }

    override fun handleOnDestroy() {
        instance = null
        super.handleOnDestroy()
    }

    @PluginMethod
    fun register(call: PluginCall) {
        val actions = call.getArray("actions")
        if (actions == null || actions.length() == 0) {
            firstActionId = null
            call.resolve()
            return
        }
        val first = actions.getJSONObject(0)
        firstActionId = first.optString("id", null)
        call.resolve()
    }

    /** Called by the tile service when the tile is tapped. */
    fun deliverAction(actionId: String) {
        val data = JSObject()
        data.put("actionId", actionId)
        notifyListeners("quickAction", data)
    }
}
