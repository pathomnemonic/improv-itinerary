package com.improvitinerary.app

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.mlkit.genai.prompt.Generation
import com.google.mlkit.genai.prompt.TextPart
import com.google.mlkit.genai.prompt.generateContentRequest
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.launch

/**
 * OnDeviceAI: the web layer's bridge to Gemini Nano through the ML Kit
 * GenAI Prompt API (on device via AICore). No model weights ship in the
 * app; AICore serves the system model on supported devices and reports
 * a feature status everywhere else.
 *
 * Methods mirror the TypeScript interface in src/services/ondevice-ai.ts:
 *   getAvailability() -> { status: available|downloadable|downloading|unavailable }
 *   downloadModel()   -> { status } after attempting the model download
 *   generate({prompt}) -> { text } the model's raw reply
 *
 * The reply is returned unparsed on purpose: the web layer parses it and
 * grounds every candidate against the source text before anything is
 * imported (src/parse/model-grounding.ts).
 */
@CapacitorPlugin(name = "OnDeviceAI")
class OnDeviceAIPlugin : Plugin() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    private fun statusName(raw: Any): String {
        // FeatureStatus is an enum whose name matches the web layer's
        // vocabulary except for case; normalize defensively so an ML Kit
        // rename degrades to "unavailable" instead of a wrong state.
        return when (raw.toString().uppercase()) {
            "AVAILABLE" -> "available"
            "DOWNLOADABLE" -> "downloadable"
            "DOWNLOADING" -> "downloading"
            else -> "unavailable"
        }
    }

    @PluginMethod
    fun getAvailability(call: PluginCall) {
        scope.launch {
            try {
                val model = Generation.getClient()
                val result = JSObject()
                result.put("status", statusName(model.checkStatus()))
                call.resolve(result)
            } catch (e: Exception) {
                val result = JSObject()
                result.put("status", "unavailable")
                call.resolve(result)
            }
        }
    }

    @PluginMethod
    fun downloadModel(call: PluginCall) {
        scope.launch {
            try {
                val model = Generation.getClient()
                // The download flow completes when the model is ready and
                // throws on failure; either way the rechecked status is
                // the answer the web layer acts on.
                try {
                    model.download().collect { }
                } catch (e: Exception) {
                    // Fall through to the status recheck.
                }
                val result = JSObject()
                result.put("status", statusName(model.checkStatus()))
                call.resolve(result)
            } catch (e: Exception) {
                val result = JSObject()
                result.put("status", "unavailable")
                call.resolve(result)
            }
        }
    }

    @PluginMethod
    fun generate(call: PluginCall) {
        val prompt = call.getString("prompt")
        if (prompt.isNullOrEmpty()) {
            call.reject("prompt is required")
            return
        }
        scope.launch {
            try {
                val model = Generation.getClient()
                val response = model.generateContent(
                    generateContentRequest(TextPart(prompt)) { }
                )
                val text = response.candidates.firstOrNull()?.text ?: ""
                val result = JSObject()
                result.put("text", text)
                call.resolve(result)
            } catch (e: Exception) {
                call.reject("On device generation failed: ${e.message}", e)
            }
        }
    }
}
