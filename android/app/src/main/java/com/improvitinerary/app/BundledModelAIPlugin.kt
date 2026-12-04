package com.improvitinerary.app

import android.app.ActivityManager
import android.content.Context
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.ai.edge.litertlm.Backend
import com.google.ai.edge.litertlm.ConversationConfig
import com.google.ai.edge.litertlm.Contents
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import com.google.ai.edge.litertlm.SamplerConfig
import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * BundledModelAI: the web layer's bridge to the small model the
 * traveler chose to download (services/bundled-model.ts), run by the
 * LiteRT-LM runtime. The model file is NOT part of the app bundle: the
 * web layer downloads it into the app's private Data directory,
 * verifies its SHA 256 (the sha256 method below, streaming, so the
 * 331 MB file never passes through JS memory), and only then asks
 * this plugin to generate with it.
 *
 * Methods mirror the TypeScript side in
 * src/services/bundled-model-native.ts:
 *   isSupported() -> { supported } runtime present and enough memory
 *   generate({modelPath, prompt, maxOutputTokens}) -> { text }
 *   sha256({path}) -> { hash } lowercase hex of the file at path
 *
 * The reply is returned unparsed on purpose: the web layer parses it
 * and grounds every candidate against the source text before anything
 * is imported (src/parse/model-grounding.ts), exactly as with the
 * system model bridge.
 *
 * BUILD NOTE (Nov 30, 2026): this file has NOT been compiled. This
 * environment has no Java and no Android SDK, the same limit the
 * OnDeviceAI spike recorded. The LiteRT-LM dependency is pinned to
 * 0.16.1 in app/build.gradle because 0.17 and later carry Kotlin 2.4
 * metadata this project's Kotlin 2.2 compiler cannot read, while
 * 0.16.1 builds with Kotlin 2.2 or newer (LiteRT-LM getting started
 * guide). First proof is a device build; see
 * tools/ondevice-score/run-bundled-on-device.md.
 */
@CapacitorPlugin(name = "BundledModelAI")
class BundledModelAIPlugin : Plugin() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val engineLock = Mutex()
    private var engine: Engine? = null
    private var enginePath: String? = null

    // The model's published peak memory is about 1 GB on a flagship
    // (community measurement in the model's repository). Below 3 GB
    // of total device memory the engine is too likely to be killed
    // mid parse, so the tier honestly reports unsupported and the app
    // keeps its rules parser and manual entry.
    private fun hasEnoughMemory(): Boolean {
        return try {
            val manager = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            val info = ActivityManager.MemoryInfo()
            manager.getMemoryInfo(info)
            info.totalMem >= 3_000_000_000L
        } catch (e: Exception) {
            false
        }
    }

    @PluginMethod
    fun isSupported(call: PluginCall) {
        val result = JSObject()
        result.put("supported", hasEnoughMemory())
        call.resolve(result)
    }

    @PluginMethod
    fun sha256(call: PluginCall) {
        val path = call.getString("path")
        if (path.isNullOrEmpty()) {
            call.reject("path is required")
            return
        }
        scope.launch {
            try {
                val digest = MessageDigest.getInstance("SHA-256")
                FileInputStream(File(path)).use { input ->
                    val buffer = ByteArray(1 shl 20)
                    while (true) {
                        val read = input.read(buffer)
                        if (read < 0) break
                        digest.update(buffer, 0, read)
                    }
                }
                val hash = digest.digest().joinToString("") { "%02x".format(it) }
                val result = JSObject()
                result.put("hash", hash)
                call.resolve(result)
            } catch (e: Exception) {
                call.reject("Could not hash the model file: ${e.message}", e)
            }
        }
    }

    private suspend fun engineFor(modelPath: String): Engine {
        engineLock.withLock {
            val current = engine
            if (current != null && enginePath == modelPath) return current
            try {
                current?.close()
            } catch (e: Exception) {
                // Closing a half loaded engine can throw; replacing it is the point.
            }
            val config = EngineConfig(
                modelPath = modelPath,
                backend = Backend.CPU(),
                cacheDir = context.cacheDir.absolutePath,
            )
            val created = Engine(config)
            created.initialize()
            engine = created
            enginePath = modelPath
            return created
        }
    }

    @PluginMethod
    fun generate(call: PluginCall) {
        val modelPath = call.getString("modelPath")
        val prompt = call.getString("prompt")
        val maxOutputTokens = call.getInt("maxOutputTokens") ?: 512
        if (modelPath.isNullOrEmpty() || prompt.isNullOrEmpty()) {
            call.reject("modelPath and prompt are required")
            return
        }
        scope.launch {
            try {
                val active = engineFor(modelPath)
                val config = ConversationConfig(
                    systemInstruction = Contents.of(
                        "You extract structured travel data from pasted text for an itinerary app. " +
                            "Follow the instructions in the message exactly. Copy values exactly as printed. " +
                            "Reply with JSON only."
                    ),
                    samplerConfig = SamplerConfig(topK = 1, topP = 1.0, temperature = 0.0),
                    maxOutputToken = maxOutputTokens,
                )
                val text = StringBuilder()
                active.createConversation(config).use { conversation ->
                    conversation.sendMessageAsync(prompt).collect { message ->
                        text.append(message.toString())
                    }
                }
                val result = JSObject()
                result.put("text", text.toString())
                call.resolve(result)
            } catch (e: Exception) {
                call.reject("Bundled model generation failed: ${e.message}", e)
            }
        }
    }

    override fun handleOnDestroy() {
        try {
            engine?.close()
        } catch (e: Exception) {
            // Nothing useful to do while tearing down.
        }
        engine = null
        enginePath = null
        super.handleOnDestroy()
    }
}
