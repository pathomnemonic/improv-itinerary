package com.improvitinerary.app

import android.app.WallpaperManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.os.Build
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
        const val WORK_NAME = "lifeline-wallpaper-daily"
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

        activity.runOnUiThread {
            try {
                rasterizeAndSet(svg, width, height)
                call.resolve()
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
            val request = PeriodicWorkRequestBuilder<WallpaperWorker>(
                12, TimeUnit.HOURS,
                2, TimeUnit.HOURS
            ).build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                WORK_NAME,
                ExistingPeriodicWorkPolicy.KEEP,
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
     * then set it as the lock screen wallpaper.
     */
    private fun rasterizeAndSet(svg: String, width: Int, height: Int) {
        val webView = WebView(context)
        webView.setBackgroundColor(Color.TRANSPARENT)
        webView.settings.javaScriptEnabled = false
        webView.layout(0, 0, width, height)

        val html = """
            <!DOCTYPE html>
            <html><head><meta name="viewport" content="width=$width">
            <style>body{margin:0;padding:0;overflow:hidden}svg{width:100%;height:100%}</style>
            </head><body>$svg</body></html>
        """.trimIndent()

        webView.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView, url: String?) {
                view.postDelayed({
                    try {
                        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
                        val canvas = Canvas(bitmap)
                        view.draw(canvas)

                        val wm = WallpaperManager.getInstance(context)
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                            wm.setBitmap(
                                bitmap, null, true,
                                WallpaperManager.FLAG_LOCK
                            )
                        } else {
                            wm.setBitmap(bitmap)
                        }
                        bitmap.recycle()
                    } catch (_: Exception) {
                        // Wallpaper set failed; silent degradation.
                    }
                    view.destroy()
                }, 200) // Brief delay for the WebView to finish layout
            }
        }

        webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
    }
}
