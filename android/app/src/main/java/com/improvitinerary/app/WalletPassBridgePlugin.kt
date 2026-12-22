package com.improvitinerary.app

import android.app.Activity
import android.content.Intent
import android.net.Uri
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "WalletPassBridge")
class WalletPassBridgePlugin : Plugin() {

    companion object {
        private const val GOOGLE_WALLET_URL = "https://pay.google.com/gp/v/save/"
    }

    @PluginMethod
    fun addPkpass(call: PluginCall) {
        // pkpass Blob is an iOS only path.
        val result = JSObject()
        result.put("accepted", false)
        call.resolve(result)
    }

    @PluginMethod
    fun addGoogleJwt(call: PluginCall) {
        val jwt = call.getString("jwt")
        if (jwt.isNullOrEmpty()) {
            val result = JSObject()
            result.put("accepted", false)
            call.resolve(result)
            return
        }
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(GOOGLE_WALLET_URL + jwt))
        startActivityForResult(call, intent, "onSavePassResult")
    }

    @ActivityCallback
    private fun onSavePassResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val out = JSObject()
        // RESULT_OK (-1) means the user accepted.
        out.put("accepted", result.resultCode == Activity.RESULT_OK)
        call.resolve(out)
    }
}
