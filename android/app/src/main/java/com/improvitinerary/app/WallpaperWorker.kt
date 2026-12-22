package com.improvitinerary.app

import android.app.WallpaperManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * WallpaperWorker: the WorkManager periodic worker that updates the
 * lock screen wallpaper daily from the cached Lifeline SVG.
 *
 * The foreground path (the "Set as wallpaper" button on Today) renders
 * the Lifeline SVG and writes it to a known cache file in the app's
 * internal storage via WallpaperPlugin.cacheSvg. This worker reads
 * that file, rasterizes the SVG via an off-screen WebView (the same
 * path the plugin's setLockScreen uses), and sets the lock screen
 * wallpaper via WallpaperManager with FLAG_LOCK.
 *
 * When the cache file is absent or empty (the traveler has never
 * tapped "Set as wallpaper", or the file was cleared), the worker
 * returns RETRY so WorkManager re-enqueues it. When rasterization
 * or the wallpaper set fails, the worker returns RETRY. It never
 * returns SUCCESS without having set the wallpaper.
 *
 * BUILD NOTE: like WallpaperPlugin, this must be compiled with the
 * Android toolchain. The WebView rasterization is heavier than a
 * pure native worker but requires no reimplementation of the SVG
 * rendering in Kotlin.
 */
class WallpaperWorker(context: Context, params: WorkerParameters) : Worker(context, params) {

    companion object {
        /** The cache file name, shared with WallpaperPlugin.cacheSvg. */
        const val SVG_CACHE_FILE = "lifeline-wallpaper-cache.svg"

        const val TAG = "WallpaperWorker"

        /** Default rasterization dimensions when none are cached. */
        const val DEFAULT_WIDTH = 1080
        const val DEFAULT_HEIGHT = 1920

        /** How long a page may take before it is abandoned and destroyed. */
        const val RASTER_TIMEOUT_MS = 25_000L
    }

    override fun doWork(): Result {
        // Read the cached SVG from the app's internal storage.
        val cacheFile = File(applicationContext.filesDir, SVG_CACHE_FILE)
        if (!cacheFile.exists() || cacheFile.length() == 0L) {
            // No cached SVG: the traveler has never set the wallpaper
            // from the foreground. Retry later; do not claim success.
            return Result.retry()
        }

        val svg: String
        try {
            svg = cacheFile.readText()
        } catch (e: Exception) {
            return Result.retry()
        }

        if (svg.isBlank() || !svg.trimStart().startsWith("<svg")) {
            return Result.retry()
        }

        // Read cached dimensions, or use defaults.
        val dimsFile = File(applicationContext.filesDir, "lifeline-wallpaper-dims.txt")
        var width = DEFAULT_WIDTH
        var height = DEFAULT_HEIGHT
        if (dimsFile.exists()) {
            try {
                val parts = dimsFile.readText().trim().split("x")
                if (parts.size == 2) {
                    width = parts[0].toInt()
                    height = parts[1].toInt()
                }
            } catch (_: Exception) {
                // Use defaults.
            }
        }

        // Rasterize and set on the main thread (WebView requires it).
        val latch = CountDownLatch(1)
        var success = false

        Handler(Looper.getMainLooper()).post {
            try {
                rasterizeAndSet(svg, width, height) { ok ->
                    success = ok
                    latch.countDown()
                }
            } catch (_: Exception) {
                latch.countDown()
            }
        }

        // Wait up to 30 seconds for the WebView to finish.
        latch.await(30, TimeUnit.SECONDS) // the 25 s page timeout fires first

        return if (success) Result.success() else Result.retry()
    }

    /**
     * Rasterize an SVG string to a Bitmap via an off-screen WebView,
     * then set it as the lock screen wallpaper. Calls back with true
     * on success, false on failure. Must be called on the main thread.
     */
    private fun rasterizeAndSet(svg: String, width: Int, height: Int, callback: (Boolean) -> Unit) {
        val webView = WebView(applicationContext)
        webView.setBackgroundColor(Color.TRANSPARENT)
        webView.settings.javaScriptEnabled = false
        webView.layout(0, 0, width, height)

        // Call back exactly once. A page that never reports finished is
        // given up on after the timeout and its WebView destroyed, so it
        // cannot leak (the worker's own latch wait ends at the same time).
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
                handler.postDelayed({
                    if (done) return@postDelayed
                    try {
                        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
                        val canvas = Canvas(bitmap)
                        view.draw(canvas)

                        val wm = WallpaperManager.getInstance(applicationContext)
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                            wm.setBitmap(bitmap, null, true, WallpaperManager.FLAG_LOCK)
                        } else {
                            wm.setBitmap(bitmap)
                        }
                        bitmap.recycle()
                        finish(true)
                    } catch (e: Exception) {
                        // The worker still retries, exactly as before;
                        // the record is what makes a failure that
                        // repeats daily diagnosable.
                        Log.e(TAG, "rasterize and set failed", e)
                        finish(false)
                    }
                }, 200)
            }
        }

        webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
    }
}
