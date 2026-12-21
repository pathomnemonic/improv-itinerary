package com.improvitinerary.app

import android.content.Intent
import android.net.Uri
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "WalletPassBridge")
class WalletPassBridgePlugin : Plugin() {

    companion object {
        private const val GOOGLE_WALLET_URL = "https://pay.google.com/gp/v/save/"
        private const val REQUEST_SAVE_PASS = 10001
    }

    private var pendingCall: PluginCall? = null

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
        pendingCall = call
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(GOOGLE_WALLET_URL + jwt))
        startActivityForResult(call, intent, REQUEST_SAVE_PASS)
    }

    override fun handleOnActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.handleOnActivityResult(requestCode, resultCode, data)
        if (requestCode == REQUEST_SAVE_PASS) {
            val call = pendingCall ?: return
            pendingCall = null
            val result = JSObject()
            // RESULT_OK (-1) means the user accepted.
            result.put("accepted", resultCode == android.app.Activity.RESULT_OK)
            call.resolve(result)
        }
    }
}
