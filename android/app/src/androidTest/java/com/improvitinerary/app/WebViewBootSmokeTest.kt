package com.improvitinerary.app

import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * WebView boot smoke test: launches the app's main activity, waits for the
 * WebView to appear, and asserts the app root renders visible text (the
 * traveler's first screen). All sample data is fictional.
 *
 * This runs in the Android emulator job in the device farm workflow.
 */
@RunWith(AndroidJUnit4::class)
class WebViewBootSmokeTest {

    @Test
    fun appBootsAndShowsVisibleText() {
        val scenario = ActivityScenario.launch(MainActivity::class.java)

        scenario.onActivity { activity ->
            assertNotNull("Activity should not be null", activity)
        }

        // Give the WebView time to boot and render
        Thread.sleep(8000)

        val latch = CountDownLatch(1)
        var foundWebView = false
        var visibleText = ""

        scenario.onActivity { activity ->
            val webView = findWebView(activity.window.decorView)
            if (webView != null) {
                foundWebView = true
                // Evaluate JS to get the visible text
                webView.evaluateJavascript(
                    "(document.body && document.body.innerText) || ''"
                ) { result ->
                    visibleText = result?.replace("\"", "") ?: ""
                    latch.countDown()
                }
            } else {
                latch.countDown()
            }
        }

        assertTrue("Should complete within timeout", latch.await(15, TimeUnit.SECONDS))
        assertTrue(
            "Should find a WebView in the activity",
            foundWebView
        )
        assertTrue(
            "WebView should render visible text (the traveler's first screen), got ${visibleText.length} characters",
            visibleText.trim().length > 10
        )
    }

    private fun findWebView(view: android.view.View): WebView? {
        if (view is WebView) return view
        if (view is android.view.ViewGroup) {
            for (i in 0 until view.childCount) {
                val found = findWebView(view.getChildAt(i))
                if (found != null) return found
            }
        }
        return null
    }
}
