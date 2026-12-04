package com.improvitinerary.app

import android.util.Base64
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject
import java.io.File

/**
 * ShareInbox: the app side of the native share inbox
 * (src/services/share-inbox.ts) on Android. ShareInboxStore deposits
 * what other apps share into the app's files (shared-inbox/inbox.json
 * plus the files themselves); this plugin is the drain:
 *
 *   takeShared() -> { items } reads the manifest, returns text and
 *     url items as they are and file items with their bytes base64
 *     encoded, then deletes the inbox, so a share is offered once.
 *     With nothing deposited it resolves { items: [] }.
 *
 * The manifest shape is shared with the iOS share extension; see
 * ShareInboxStore for the format.
 *
 * BUILD NOTE (Dec 4, 2026): this file has NOT been compiled. This
 * environment has no Java and no Android SDK, the same limit the
 * other app local plugins recorded. It follows the WidgetBridgePlugin
 * pattern in this package and is registered in MainActivity; it must
 * be built with the Android toolchain before it can be trusted.
 */
@CapacitorPlugin(name = "ShareInbox")
class ShareInboxPlugin : Plugin() {

    @PluginMethod
    fun takeShared(call: PluginCall) {
        val inbox = ShareInboxStore.inboxDir(context)
        val manifest = File(inbox, ShareInboxStore.MANIFEST)
        val out = JSObject()
        val items = JSArray()
        out.put("items", items)
        if (!manifest.exists()) {
            call.resolve(out)
            return
        }
        try {
            val parsed = JSONObject(manifest.readText())
            val entries = parsed.optJSONArray("items")
            val filesDir = File(inbox, ShareInboxStore.FILES_DIR)
            if (entries != null) {
                for (i in 0 until entries.length()) {
                    val entry = entries.optJSONObject(i) ?: continue
                    val item = JSObject()
                    when (entry.optString("kind")) {
                        "text" -> {
                            item.put("kind", "text")
                            item.put("text", entry.optString("text"))
                        }
                        "url" -> {
                            item.put("kind", "url")
                            item.put("url", entry.optString("url"))
                        }
                        "file" -> {
                            val name = entry.optString("fileName")
                            val file = File(filesDir, name)
                            if (!file.exists()) continue
                            item.put("kind", "file")
                            item.put("name", name)
                            item.put("mimeType", entry.optString("mimeType", "application/octet-stream"))
                            item.put("base64", Base64.encodeToString(file.readBytes(), Base64.NO_WRAP))
                        }
                        else -> continue
                    }
                    items.put(item)
                }
            }
        } catch (e: Exception) {
            // A manifest that cannot be read drains as empty rather
            // than failing the share view.
        }
        // The drain is the delivery: a share is offered once.
        inbox.deleteRecursively()
        call.resolve(out)
    }
}
