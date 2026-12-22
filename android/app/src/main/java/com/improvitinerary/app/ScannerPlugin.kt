package com.improvitinerary.app

import android.app.Activity
import android.graphics.BitmapFactory
import android.util.Base64
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.documentscanner.GmsDocumentScanner
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions

/**
 * Scanner: the native half of the web layer's ScannerPort and LiveTextPort.
 * Document scanning uses ML Kit Document Scanner, barcode scanning uses
 * the Google Code Scanner, and text recognition uses ML Kit Text Recognition.
 * Everything runs on the device; no image leaves.
 *
 * BUILD NOTE: this file has NOT been compiled. This environment has no Java
 * and no Android SDK, the same limit the other app local plugins recorded.
 * It follows the TripMediaLibraryPlugin pattern in this package and is
 * registered in MainActivity; it must be built with the Android toolchain
 * before it can be trusted.
 */
@CapacitorPlugin(name = "Scanner")
class ScannerPlugin : Plugin() {

    // The document scanner launches an IntentSender, which does not fit
    // Capacitor 8's startActivityForResult overloads (they take Intent,
    // not IntentSenderRequest). An ActivityResultLauncher registered in
    // load() carries it instead; the PluginCall is saved through the
    // bridge's saved call mechanism and retrieved in the launcher callback.
    private lateinit var documentScanLauncher: ActivityResultLauncher<IntentSenderRequest>
    private var savedDocumentScanCallId: String? = null

    override fun load() {
        super.load()
        documentScanLauncher = activity.registerForActivityResult(
            ActivityResultContracts.StartIntentSenderForResult()
        ) { result ->
            val callId = savedDocumentScanCallId ?: return@registerForActivityResult
            savedDocumentScanCallId = null
            val call = bridge.getSavedCall(callId) ?: return@registerForActivityResult
            bridge.releaseCall(call)

            if (result.resultCode != Activity.RESULT_OK || result.data == null) {
                call.resolve(JSObject())  // cancelled
                return@registerForActivityResult
            }
            val scanResult = GmsDocumentScanningResult.fromActivityResultIntent(result.data)
            val pages = scanResult?.pages
            if (pages.isNullOrEmpty()) {
                call.resolve(JSObject())
                return@registerForActivityResult
            }
            val page = pages[0]
            try {
                val uri = page.imageUri
                val stream = context.contentResolver.openInputStream(uri) ?: run {
                    call.resolve(JSObject())
                    return@registerForActivityResult
                }
                val bytes = stream.use { it.readBytes() }
                val out = JSObject()
                out.put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP))
                out.put("mimeType", "image/jpeg")
                // The declared document scanner artifact (play-services-mlkit-
                // document-scanner:16.0.0-beta1) exposes no corners member on
                // its Page type. Android resolves base64 and mimeType only,
                // matching iOS (no corners) and the web fallback (corners
                // undefined). The TypeScript contract makes corners optional.
                call.resolve(out)
            } catch (e: Exception) {
                call.reject(e.message ?: "Could not read the scanned page")
            }
        }
    }

    // -----------------------------------------------------------------------
    // scanDocument: ML Kit GmsDocumentScanner
    // -----------------------------------------------------------------------

    @PluginMethod
    fun scanDocument(call: PluginCall) {
        val options = GmsDocumentScannerOptions.Builder()
            .setGalleryImportAllowed(false)
            .setPageLimit(1)
            .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG)
            .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL)
            .build()
        val scanner: GmsDocumentScanner = GmsDocumentScanning.getClient(options)
        scanner.getStartScanIntent(activity).addOnSuccessListener { intentSender ->
            bridge.saveCall(call)
            savedDocumentScanCallId = call.callbackId
            val request = IntentSenderRequest.Builder(intentSender).build()
            documentScanLauncher.launch(request)
        }.addOnFailureListener {
            // Scanner not available on this device.
            call.resolve(JSObject())  // null to the bridge
        }
    }

    // -----------------------------------------------------------------------
    // scanCode: Google Code Scanner
    // -----------------------------------------------------------------------

    @PluginMethod
    fun scanCode(call: PluginCall) {
        try {
            val scannerOptions = GmsBarcodeScannerOptions.Builder()
                .enableAutoZoom()
                .build()
            val scanner = GmsBarcodeScanning.getClient(context, scannerOptions)
            scanner.startScan()
                .addOnSuccessListener { barcode ->
                    val out = JSObject()
                    out.put("format", barcodeFormatName(barcode.format))
                    out.put("text", barcode.rawValue ?: "")
                    call.resolve(out)
                }
                .addOnCanceledListener {
                    call.resolve(JSObject())  // cancelled
                }
                .addOnFailureListener {
                    call.reject(it.message ?: "Barcode scanning failed")
                }
        } catch (e: Exception) {
            call.reject(e.message ?: "Barcode scanner not available")
        }
    }

    private fun barcodeFormatName(format: Int): String = when (format) {
        Barcode.FORMAT_QR_CODE -> "QR_CODE"
        Barcode.FORMAT_EAN_13 -> "EAN_13"
        Barcode.FORMAT_EAN_8 -> "EAN_8"
        Barcode.FORMAT_UPC_A -> "UPC_A"
        Barcode.FORMAT_UPC_E -> "UPC_E"
        Barcode.FORMAT_CODE_128 -> "CODE_128"
        Barcode.FORMAT_CODE_39 -> "CODE_39"
        Barcode.FORMAT_CODE_93 -> "CODE_93"
        Barcode.FORMAT_ITF -> "ITF"
        Barcode.FORMAT_PDF417 -> "PDF417"
        Barcode.FORMAT_AZTEC -> "AZTEC"
        Barcode.FORMAT_DATA_MATRIX -> "DATA_MATRIX"
        Barcode.FORMAT_CODABAR -> "CODABAR"
        else -> "UNKNOWN"
    }

    // -----------------------------------------------------------------------
    // readFrame: ML Kit Text Recognition
    // -----------------------------------------------------------------------

    @PluginMethod
    fun readFrame(call: PluginCall) {
        val base64 = call.getString("base64")
        if (base64 == null) {
            call.reject("readFrame needs a base64 image")
            return
        }
        val bytes = Base64.decode(base64, Base64.DEFAULT)
        val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        if (bitmap == null) {
            call.reject("readFrame could not decode the image")
            return
        }
        val image = InputImage.fromBitmap(bitmap, 0)
        val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
        recognizer.process(image)
            .addOnSuccessListener { visionText ->
                val blocks = JSArray()
                val lines = mutableListOf<String>()
                // ML Kit returns blocks in reading order already.
                for (block in visionText.textBlocks) {
                    for (line in block.lines) {
                        val text = line.text
                        if (text.isBlank()) continue
                        lines.add(text)
                        val box = line.boundingBox
                        val entry = JSObject()
                        entry.put("text", text)
                        entry.put("x", box?.left ?: 0)
                        entry.put("y", box?.top ?: 0)
                        entry.put("w", if (box != null) box.right - box.left else 0)
                        entry.put("h", if (box != null) box.bottom - box.top else 0)
                        blocks.put(entry)
                    }
                }
                val out = JSObject()
                out.put("text", lines.joinToString("\n"))
                out.put("blocks", blocks)
                call.resolve(out)
            }
            .addOnFailureListener {
                call.reject(it.message ?: "Text recognition failed")
            }
    }
}
