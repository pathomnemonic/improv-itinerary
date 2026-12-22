package com.improvitinerary.app

import android.app.WallpaperManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File
import java.util.concurrent.TimeUnit

/**
 * WallpaperPlugin: sets the device's lock screen wallpaper from an
 * SVG string, and manages the daily background refresh via WorkManager.
 *
 * Android only. On iOS this plugin is not registered and the TypeScript
 * bridge resolves silently.
 *
 * BUILD NOTE: this file follows the ShareInboxPlugin pattern in this
 * package. It must be compiled with the Android toolchain.
 */
@CapacitorPlugin(name = "Wallpaper")
class WallpaperPlugin : Plugin() {

    companion object {
        const val TAG = "WallpaperPlugin"
        const val WORK_NAME = "lifeline-wallpaper-daily"

        /** Give up on a page that never reports finished, and free its WebView. */
        const val RASTER_TIMEOUT_MS = 30_000L

        /** Largest SVG text and canvas edge accepted (same bounds the worker applies). */
        const val MAX_SVG_CHARS = 2_000_000
        const val MAX_EDGE_PX = 4096

        /** True when the text is a non-blank SVG document of a sane size. */
        fun isValidSvg(svg: String): Boolean =
            svg.isNotBlank() && svg.length <= MAX_SVG_CHARS && svg.trimStart().startsWith("<svg")

        fun isValidSize(width: Int, height: Int): Boolean =
            width in 1..MAX_EDGE_PX && height in 1..MAX_EDGE_PX
    }

    @PluginMethod
    fun setLockScreen(call: PluginCall) {
        val svg = call.getString("svg")
        if (svg == null) {
            call.reject("No SVG provided")
            return
        }
        val width = call.getInt("width", 1080)!!
        val height = call.getInt("height", 1920)!!
        if (!isValidSvg(svg)) {
            call.reject("Not a usable SVG")
            return
        }
        if (!isValidSize(width, height)) {
            call.reject("Unusable wallpaper size")
            return
        }

        activity.runOnUiThread {
            try {
                rasterizeAndSet(svg, width, height) { ok ->
                    if (ok) call.resolve() else call.reject("Failed to set wallpaper")
                }
            } catch (e: Exception) {
                call.reject("Failed to set wallpaper: ${e.message}")
            }
        }
    }


    /**
     * Cache the SVG string and dimensions to internal storage so the
     * background worker can read them without spinning up the app.
     * Called by the bridge after every foreground wallpaper set.
     */
    @PluginMethod
    fun cacheSvg(call: PluginCall) {
        val svg = call.getString("svg")
        if (svg == null) {
            call.reject("No SVG provided")
            return
        }
        val width = call.getInt("width", 1080)!!
        val height = call.getInt("height", 1920)!!
        try {
            File(context.filesDir, WallpaperWorker.SVG_CACHE_FILE).writeText(svg)
            File(context.filesDir, "lifeline-wallpaper-dims.txt").writeText("${width}x${height}")
            call.resolve()
        } catch (e: Exception) {
            call.reject("Failed to cache SVG: ${e.message}")
        }
    }

    @PluginMethod
    fun enableDaily(call: PluginCall) {
        try {
            // Once a day, within a four hour window.
            val request = PeriodicWorkRequestBuilder<WallpaperWorker>(
                24, TimeUnit.HOURS,
                4, TimeUnit.HOURS
            ).build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                WORK_NAME,
                ExistingPeriodicWorkPolicy.UPDATE, // moves an already scheduled 12 hour job to the daily cadence
                request
            )
            call.resolve()
        } catch (e: Exception) {
            call.reject("Failed to enable daily wallpaper: ${e.message}")
        }
    }

    @PluginMethod
    fun disableDaily(call: PluginCall) {
        try {
            WorkManager.getInstance(context).cancelUniqueWork(WORK_NAME)
            call.resolve()
        } catch (e: Exception) {
            call.reject("Failed to disable daily wallpaper: ${e.message}")
        }
    }

    /**
     * Rasterize an SVG string to a Bitmap via an off-screen WebView,
     * then set it as the lock screen wallpaper. Calls back exactly once:
     * true on success, false on failure or when the page never reports
     * finished within RASTER_TIMEOUT_MS (the WebView is then destroyed,
     * so a page that never loads cannot leak it). Main thread only.
     */
    private fun rasterizeAndSet(svg: String, width: Int, height: Int, callback: (Boolean) -> Unit) {
        val webView = WebView(context)
        webView.setBackgroundColor(Color.TRANSPARENT)
        webView.settings.javaScriptEnabled = false
        webView.layout(0, 0, width, height)

        val handler = Handler(Looper.getMainLooper())
        var done = false
        val finish = { ok: Boolean ->
            if (!done) {
                done = true
                handler.removeCallbacksAndMessages(null)
                webView.destroy()
                callback(ok)
            }
        }
        handler.postDelayed({ finish(false) }, RASTER_TIMEOUT_MS)

        val html = """
            <!DOCTYPE html>
            <html><head><meta name="viewport" content="width=$width">
            <style>body{margin:0;padding:0;overflow:hidden}svg{width:100%;height:100%}</style>
            </head><body>$svg</body></html>
        """.trimIndent()

        webView.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView, url: String?) {
                // Brief delay for the WebView to finish layout.
                handler.postDelayed({
                    if (done) return@postDelayed
                    try {
                        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
                        val canvas = Canvas(bitmap)
                        view.draw(canvas)

                        val wm = WallpaperManager.getInstance(context)
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                            wm.setBitmap(bitmap, null, true, WallpaperManager.FLAG_LOCK)
                        } else {
                            wm.setBitmap(bitmap)
                        }
                        bitmap.recycle()
                        finish(true)
                    } catch (e: Exception) {
                        // The set still fails, exactly as before; the
                        // record is what makes the failure diagnosable.
                        Log.e(TAG, "rasterize and set failed", e)
                        finish(false)
                    }
                }, 200)
            }
        }

        webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
    }
}
