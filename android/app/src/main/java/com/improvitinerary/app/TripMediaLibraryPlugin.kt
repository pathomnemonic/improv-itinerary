package com.improvitinerary.app

import android.Manifest
import android.app.Activity
import android.content.ContentUris
import android.net.Uri
import android.provider.MediaStore
import android.util.Base64
import androidx.activity.result.ActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * TripMediaLibrary: the native half of the web layer's photo library
 * seam (src/services/media-library.ts). The gallery import is a one
 * time scan per trip, started by the traveler: this plugin lists the
 * photos taken inside the trip's window with their capture time and
 * position, and reads the bytes only for the photos the traveler
 * keeps in the review. Photos never leave the device from here.
 *
 * Methods mirror the TypeScript port in media-library.ts:
 *   requestPermission() -> { granted }
 *   list({from, to, limit}) -> { assets } where from and to are local
 *     wall clock strings "yyyy-MM-dd'T'HH:mm:ss" and each asset
 *     carries id, name, takenAt (same wall clock format), and
 *     lat/lng when the store still has a position for the photo.
 *   read({id}) -> { base64, mimeType }
 *   pick({multiple}) -> { assets } opens the system photo picker
 *     (Android photo picker). No library permission is requested
 *     for a pick.
 *
 * The manifest already declares the read permissions for the photo
 * attach feature (READ_MEDIA_IMAGES, and READ_EXTERNAL_STORAGE up to
 * API 32); this plugin asks for them under the "photos" alias.
 * Positions: MediaStore only exposes latitude and longitude columns
 * on older Android, and only with media location access on newer
 * versions, so an asset simply omits them when the store has none;
 * the web layer matches those photos by time alone.
 *
 * BUILD NOTE (Dec 4, 2026): this file has NOT been compiled. This
 * environment has no Java and no Android SDK, the same limit the
 * other app local plugins recorded. It follows the WidgetBridgePlugin
 * pattern in this package and is registered in MainActivity; it must
 * be built with the Android toolchain before it can be trusted.
 */
@CapacitorPlugin(
    name = "TripMediaLibrary",
    permissions = [
        Permission(
            alias = "photos",
            strings = [
                Manifest.permission.READ_MEDIA_IMAGES,
                Manifest.permission.READ_EXTERNAL_STORAGE
            ]
        )
    ]
)
class TripMediaLibraryPlugin : Plugin() {

    private fun wallClock(): SimpleDateFormat =
        SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US)

    @PluginMethod
    fun requestPermission(call: PluginCall) {
        if (getPermissionState("photos") == PermissionState.GRANTED) {
            val out = JSObject()
            out.put("granted", true)
            call.resolve(out)
        } else {
            requestPermissionForAlias("photos", call, "permissionCallback")
        }
    }

    @PermissionCallback
    private fun permissionCallback(call: PluginCall) {
        val out = JSObject()
        out.put("granted", getPermissionState("photos") == PermissionState.GRANTED)
        call.resolve(out)
    }

    @PluginMethod
    fun list(call: PluginCall) {
        val fromText = call.getString("from")
        val toText = call.getString("to")
        if (fromText == null || toText == null) {
            call.reject("list needs from and to")
            return
        }
        val format = wallClock()
        val fromMs: Long
        val toMs: Long
        try {
            fromMs = format.parse(fromText)?.time ?: throw IllegalArgumentException("from")
            toMs = format.parse(toText)?.time ?: throw IllegalArgumentException("to")
        } catch (e: Exception) {
            call.reject("list could not read the from and to dates")
            return
        }
        val limit = call.getInt("limit") ?: 400
        val assets = JSArray()
        val projection = arrayOf(
            MediaStore.Images.Media._ID,
            MediaStore.Images.Media.DISPLAY_NAME,
            MediaStore.Images.Media.DATE_TAKEN
        )
        val selection = "${MediaStore.Images.Media.DATE_TAKEN} >= ? AND ${MediaStore.Images.Media.DATE_TAKEN} <= ?"
        val args = arrayOf(fromMs.toString(), toMs.toString())
        context.contentResolver.query(
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
            projection,
            selection,
            args,
            "${MediaStore.Images.Media.DATE_TAKEN} ASC"
        )?.use { cursor ->
            val idCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media._ID)
            val nameCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DISPLAY_NAME)
            val takenCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_TAKEN)
            // Position columns exist only on older stores; -1 when absent.
            @Suppress("DEPRECATION")
            val latCol = cursor.getColumnIndex(MediaStore.Images.Media.LATITUDE)
            @Suppress("DEPRECATION")
            val lngCol = cursor.getColumnIndex(MediaStore.Images.Media.LONGITUDE)
            var count = 0
            while (cursor.moveToNext() && count < limit) {
                val entry = JSObject()
                entry.put("id", cursor.getLong(idCol).toString())
                val name = cursor.getString(nameCol)
                if (name != null) entry.put("name", name)
                val taken = cursor.getLong(takenCol)
                if (taken > 0) entry.put("takenAt", format.format(Date(taken)))
                if (latCol >= 0 && lngCol >= 0 && !cursor.isNull(latCol) && !cursor.isNull(lngCol)) {
                    entry.put("lat", cursor.getDouble(latCol))
                    entry.put("lng", cursor.getDouble(lngCol))
                }
                assets.put(entry)
                count++
            }
        }
        val out = JSObject()
        out.put("assets", assets)
        call.resolve(out)
    }

    @PluginMethod
    fun read(call: PluginCall) {
        val id = call.getString("id")
        if (id == null) {
            call.reject("read needs an id")
            return
        }
        val uri: Uri = ContentUris.withAppendedId(
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
            id.toLongOrNull() ?: run {
                call.reject("read found no photo with that id")
                return
            }
        )
        try {
            val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
            if (bytes == null) {
                call.reject("read could not load the photo")
                return
            }
            val out = JSObject()
            out.put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP))
            out.put("mimeType", context.contentResolver.getType(uri) ?: "image/jpeg")
            call.resolve(out)
        } catch (e: Exception) {
            call.reject("read could not load the photo")
        }
    }

    // -----------------------------------------------------------------------
    // pick: Android photo picker (no permission needed)
    // -----------------------------------------------------------------------

    @PluginMethod
    fun pick(call: PluginCall) {
        val multiple = call.getBoolean("multiple") ?: false
        try {
            val intent = if (multiple) {
                android.content.Intent(android.content.Intent.ACTION_PICK).apply {
                    type = "image/*"
                    putExtra(android.content.Intent.EXTRA_ALLOW_MULTIPLE, true)
                }
            } else {
                android.content.Intent(android.content.Intent.ACTION_PICK).apply {
                    type = "image/*"
                }
            }
            startActivityForResult(call, intent, "onPickResult")
        } catch (e: Exception) {
            val out = JSObject()
            out.put("assets", JSArray())
            call.resolve(out)
        }
    }

    @ActivityCallback
    private fun onPickResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val assets = JSArray()
        if (result.resultCode != Activity.RESULT_OK || result.data == null) {
            val out = JSObject()
            out.put("assets", assets)
            call.resolve(out)
            return
        }
        val data = result.data!!
        val uris = mutableListOf<Uri>()
        val clipData = data.clipData
        if (clipData != null) {
            for (i in 0 until clipData.itemCount) {
                clipData.getItemAt(i)?.uri?.let { uris.add(it) }
            }
        } else {
            data.data?.let { uris.add(it) }
        }
        val format = wallClock()
        for (uri in uris) {
            val entry = JSObject()
            // Try to resolve a MediaStore ID for the picked URI.
            val idStr = uri.lastPathSegment ?: uri.toString()
            entry.put("id", idStr)
            // Try to read metadata from MediaStore if the URI is a content URI.
            try {
                val projection = arrayOf(
                    MediaStore.Images.Media.DISPLAY_NAME,
                    MediaStore.Images.Media.DATE_TAKEN
                )
                context.contentResolver.query(uri, projection, null, null, null)?.use { cursor ->
                    if (cursor.moveToFirst()) {
                        val nameCol = cursor.getColumnIndex(MediaStore.Images.Media.DISPLAY_NAME)
                        val takenCol = cursor.getColumnIndex(MediaStore.Images.Media.DATE_TAKEN)
                        if (nameCol >= 0) {
                            val name = cursor.getString(nameCol)
                            if (name != null) entry.put("name", name)
                        }
                        if (takenCol >= 0) {
                            val taken = cursor.getLong(takenCol)
                            if (taken > 0) entry.put("takenAt", format.format(Date(taken)))
                        }
                    }
                }
            } catch (_: Exception) {
                // Metadata not available; the web layer matches by time alone.
            }
            assets.put(entry)
        }
        val out = JSObject()
        out.put("assets", assets)
        call.resolve(out)
    }
}
