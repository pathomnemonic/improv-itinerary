package com.improvitinerary.app

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable
import com.google.android.gms.wearable.CapabilityClient

/**
 * WatchBridge: the web layer's bridge to the Wear OS companion
 * (src/services/watch-bridge.ts). Uses the Data Layer API to
 * send the plan and follow state to a paired watch.
 *
 * Methods mirror the TypeScript side:
 *   publish({json}) -> { written }  puts the plan JSON as a
 *     data item at /improv/watch-plan.
 *   clear()  deletes the plan path's items across all nodes.
 *   publishFollow({json}) -> { written }  puts the follow
 *     state at /improv/watch-follow.
 *   clearFollow()  deletes the follow path's items across all
 *     nodes.
 *   sendHaptic({name})  sends a haptic word as a message to
 *     all connected nodes.
 *   isReachable() -> { reachable }  whether any watch node
 *     carrying the companion capability is reachable.
 *
 * BUILD NOTE (Dec 21, 2026): this file has NOT been compiled.
 * This environment has no Android SDK. It follows the
 * WidgetBridgePlugin pattern in this package.
 */
@CapacitorPlugin(name = "WatchBridge")
class WatchBridgePlugin : Plugin() {

    private val planPath = "/improv/watch-plan"
    private val followPath = "/improv/watch-follow"

    @PluginMethod
    fun publish(call: PluginCall) {
        val json = call.getString("json")
        if (json == null) {
            val result = JSObject()
            result.put("written", false)
            call.resolve(result)
            return
        }
        try {
            val request = PutDataMapRequest.create(planPath)
            request.dataMap.putString("json", json)
            request.setUrgent()
            val dataClient = Wearable.getDataClient(context)
            dataClient.putDataItem(request.asPutDataRequest()).addOnSuccessListener {
                val result = JSObject()
                result.put("written", true)
                call.resolve(result)
            }.addOnFailureListener {
                val result = JSObject()
                result.put("written", false)
                call.resolve(result)
            }
        } catch (e: Exception) {
            val result = JSObject()
            result.put("written", false)
            call.resolve(result)
        }
    }

    @PluginMethod
    fun clear(call: PluginCall) {
        try {
            val dataClient = Wearable.getDataClient(context)
            dataClient.deleteDataItems(
                android.net.Uri.Builder()
                    .scheme("wear")
                    .authority("*")
                    .path(planPath)
                    .build()
            )
        } catch (e: Exception) {
            // Best effort.
        }
        call.resolve()
    }

    @PluginMethod
    fun publishFollow(call: PluginCall) {
        val json = call.getString("json")
        if (json == null) {
            val result = JSObject()
            result.put("written", false)
            call.resolve(result)
            return
        }
        try {
            val request = PutDataMapRequest.create(followPath)
            request.dataMap.putString("json", json)
            request.setUrgent()
            val dataClient = Wearable.getDataClient(context)
            dataClient.putDataItem(request.asPutDataRequest()).addOnSuccessListener {
                val result = JSObject()
                result.put("written", true)
                call.resolve(result)
            }.addOnFailureListener {
                val result = JSObject()
                result.put("written", false)
                call.resolve(result)
            }
        } catch (e: Exception) {
            val result = JSObject()
            result.put("written", false)
            call.resolve(result)
        }
    }

    @PluginMethod
    fun clearFollow(call: PluginCall) {
        try {
            val dataClient = Wearable.getDataClient(context)
            dataClient.deleteDataItems(
                android.net.Uri.Builder()
                    .scheme("wear")
                    .authority("*")
                    .path(followPath)
                    .build()
            )
        } catch (e: Exception) {
            // Best effort.
        }
        call.resolve()
    }

    @PluginMethod
    fun sendHaptic(call: PluginCall) {
        val name = call.getString("name") ?: ""
        try {
            val nodeClient = Wearable.getNodeClient(context)
            val messageClient = Wearable.getMessageClient(context)
            nodeClient.connectedNodes.addOnSuccessListener { nodes ->
                for (node in nodes) {
                    messageClient.sendMessage(node.id, "/improv/haptic", name.toByteArray())
                }
            }
        } catch (e: Exception) {
            // Best effort.
        }
        call.resolve()
    }

    @PluginMethod
    fun isReachable(call: PluginCall) {
        try {
            val capabilityClient = Wearable.getCapabilityClient(context)
            capabilityClient.getCapability(
                "improv_watch_companion",
                CapabilityClient.FILTER_REACHABLE
            ).addOnSuccessListener { capabilityInfo ->
                val result = JSObject()
                result.put("reachable", capabilityInfo.nodes.isNotEmpty())
                call.resolve(result)
            }.addOnFailureListener {
                val result = JSObject()
                result.put("reachable", false)
                call.resolve(result)
            }
        } catch (e: Exception) {
            val result = JSObject()
            result.put("reachable", false)
            call.resolve(result)
        }
    }
}
