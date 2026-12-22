package com.improvitinerary.app

import android.app.Activity
import android.content.Intent
import android.nfc.NdefMessage
import android.nfc.NdefRecord
import android.nfc.NfcAdapter
import android.nfc.Tag
import android.nfc.tech.Ndef
import android.nfc.tech.NdefFormatable
import android.os.Bundle
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "NfcBridge")
class NfcBridgePlugin : Plugin() {

    private var nfcAdapter: NfcAdapter? = null

    override fun load() {
        nfcAdapter = NfcAdapter.getDefaultAdapter(context)
    }

    @PluginMethod
    fun shareText(call: PluginCall) {
        val adapter = nfcAdapter
        if (adapter == null || !adapter.isEnabled) {
            val result = JSObject()
            result.put("written", false)
            call.resolve(result)
            return
        }
        val text = call.getString("text") ?: ""
        val record = NdefRecord.createTextRecord("en", text)
        val message = NdefMessage(arrayOf(record))

        // Enable reader mode to write when a tag is tapped.
        val activity = this.activity ?: run {
            val result = JSObject()
            result.put("written", false)
            call.resolve(result)
            return
        }
        adapter.enableReaderMode(
            activity,
            { tag ->
                val written = writeNdefToTag(tag, message)
                adapter.disableReaderMode(activity)
                val result = JSObject()
                result.put("written", written)
                call.resolve(result)
            },
            NfcAdapter.FLAG_READER_NFC_A or
                NfcAdapter.FLAG_READER_NFC_B or
                NfcAdapter.FLAG_READER_NFC_V or
                NfcAdapter.FLAG_READER_NFC_F,
            null
        )
    }

    @PluginMethod
    fun readText(call: PluginCall) {
        val adapter = nfcAdapter
        if (adapter == null || !adapter.isEnabled) {
            val result = JSObject()
            result.put("text", JSObject.NULL)
            call.resolve(result)
            return
        }
        val activity = this.activity ?: run {
            val result = JSObject()
            result.put("text", JSObject.NULL)
            call.resolve(result)
            return
        }
        adapter.enableReaderMode(
            activity,
            { tag ->
                adapter.disableReaderMode(activity)
                val text = readNdefTextFromTag(tag)
                val result = JSObject()
                if (text != null) {
                    result.put("text", text)
                } else {
                    result.put("text", JSObject.NULL)
                }
                call.resolve(result)
            },
            NfcAdapter.FLAG_READER_NFC_A or
                NfcAdapter.FLAG_READER_NFC_B or
                NfcAdapter.FLAG_READER_NFC_V or
                NfcAdapter.FLAG_READER_NFC_F,
            null
        )
    }

    private fun writeNdefToTag(tag: Tag, message: NdefMessage): Boolean {
        return try {
            val ndef = Ndef.get(tag)
            if (ndef != null) {
                ndef.connect()
                ndef.writeNdefMessage(message)
                ndef.close()
                true
            } else {
                val formatable = NdefFormatable.get(tag) ?: return false
                formatable.connect()
                formatable.format(message)
                formatable.close()
                true
            }
        } catch (e: Exception) {
            false
        }
    }

    private fun readNdefTextFromTag(tag: Tag): String? {
        return try {
            val ndef = Ndef.get(tag) ?: return null
            ndef.connect()
            val message = ndef.ndefMessage ?: run { ndef.close(); return null }
            ndef.close()
            for (record in message.records) {
                if (record.tnf == NdefRecord.TNF_WELL_KNOWN &&
                    record.type.contentEquals(NdefRecord.RTD_TEXT)
                ) {
                    val payload = record.payload
                    if (payload.isEmpty()) continue
                    val langLen = (payload[0].toInt() and 0x3F)
                    if (payload.size <= langLen + 1) continue
                    val text = String(payload, langLen + 1, payload.size - langLen - 1, Charsets.UTF_8)
                    if (text.isNotEmpty()) return text
                }
            }
            null
        } catch (e: Exception) {
            null
        }
    }
}
