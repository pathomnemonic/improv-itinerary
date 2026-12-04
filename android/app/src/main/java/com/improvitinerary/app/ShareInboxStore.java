package com.improvitinerary.app;

import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.webkit.MimeTypeMap;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.FileReader;
import java.io.FileWriter;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;

/**
 * ShareInboxStore: the deposit half of the native share inbox
 * (src/services/share-inbox.ts) on Android. MainActivity hands it
 * every ACTION_SEND and ACTION_SEND_MULTIPLE intent; the store copies
 * the streams into the app's own files under shared-inbox/files/ and
 * appends to shared-inbox/inbox.json, the manifest shape the iOS
 * share extension also writes:
 *
 *   { "items": [
 *       { "kind": "text", "text": "..." },
 *       { "kind": "url", "url": "https://..." },
 *       { "kind": "file", "fileName": "booking.eml", "mimeType": "message/rfc822" }
 *   ] }
 *
 * ShareInboxPlugin is the drain. Nothing here adds anything to a
 * trip; the web layer's review does that after the traveler confirms.
 *
 * BUILD NOTE (Dec 4, 2026): this file has NOT been compiled. This
 * environment has no Java and no Android SDK, the same limit the
 * other app local code recorded. It must be built with the Android
 * toolchain before it can be trusted.
 */
final class ShareInboxStore {

    static final String INBOX_DIR = "shared-inbox";
    static final String FILES_DIR = "files";
    static final String MANIFEST = "inbox.json";

    private ShareInboxStore() {}

    static File inboxDir(Context context) {
        return new File(context.getFilesDir(), INBOX_DIR);
    }

    /** Deposits one share intent. Returns true when it carried anything. */
    static boolean deposit(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return false;
        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action) && !Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            return false;
        }
        List<JSONObject> items = new ArrayList<>();

        CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (text != null && text.toString().trim().length() > 0) {
            String value = text.toString().trim();
            try {
                JSONObject entry = new JSONObject();
                if (value.startsWith("http://") || value.startsWith("https://")) {
                    entry.put("kind", "url");
                    entry.put("url", value);
                } else {
                    entry.put("kind", "text");
                    entry.put("text", value);
                }
                items.add(entry);
            } catch (Exception ignored) {
                // A manifest entry that cannot be built is skipped, never fatal.
            }
        }

        List<Uri> uris = new ArrayList<>();
        if (Intent.ACTION_SEND.equals(action)) {
            Uri one = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (one != null) uris.add(one);
        } else {
            ArrayList<Uri> many = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (many != null) uris.addAll(many);
        }
        for (Uri uri : uris) {
            JSONObject entry = copyStream(context, uri);
            if (entry != null) items.add(entry);
        }

        if (items.isEmpty()) return false;
        append(context, items);
        return true;
    }

    private static JSONObject copyStream(Context context, Uri uri) {
        ContentResolver resolver = context.getContentResolver();
        String name = displayName(resolver, uri);
        String mime = resolver.getType(uri);
        if (mime == null) {
            String ext = MimeTypeMap.getFileExtensionFromUrl(uri.toString());
            mime = ext == null ? null : MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
        }
        if (mime == null) mime = "application/octet-stream";
        File files = new File(inboxDir(context), FILES_DIR);
        if (!files.exists()) files.mkdirs();
        File dest = new File(files, name);
        try (InputStream in = resolver.openInputStream(uri);
             OutputStream out = new FileOutputStream(dest)) {
            if (in == null) return null;
            byte[] buffer = new byte[8192];
            int read;
            while ((read = in.read(buffer)) != -1) {
                out.write(buffer, 0, read);
            }
        } catch (Exception e) {
            return null;
        }
        try {
            JSONObject entry = new JSONObject();
            entry.put("kind", "file");
            entry.put("fileName", dest.getName());
            entry.put("mimeType", mime);
            return entry;
        } catch (Exception e) {
            return null;
        }
    }

    private static String displayName(ContentResolver resolver, Uri uri) {
        String name = null;
        try (Cursor cursor = resolver.query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int col = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (col >= 0) name = cursor.getString(col);
            }
        } catch (Exception ignored) {
            // Fall through to the path segment below.
        }
        if (name == null || name.trim().isEmpty()) {
            String segment = uri.getLastPathSegment();
            name = segment == null || segment.trim().isEmpty() ? "shared-file" : segment;
        }
        // Keep the name a plain file name: no path parts ride along.
        return new File(name).getName();
    }

    private static void append(Context context, List<JSONObject> newItems) {
        File dir = inboxDir(context);
        if (!dir.exists()) dir.mkdirs();
        File manifest = new File(dir, MANIFEST);
        JSONArray items = new JSONArray();
        if (manifest.exists()) {
            try (FileReader reader = new FileReader(manifest)) {
                StringBuilder sb = new StringBuilder();
                char[] buf = new char[4096];
                int read;
                while ((read = reader.read(buf)) != -1) {
                    sb.append(buf, 0, read);
                }
                items = new JSONObject(sb.toString()).optJSONArray("items");
                if (items == null) items = new JSONArray();
            } catch (Exception ignored) {
                items = new JSONArray();
            }
        }
        for (JSONObject item : newItems) {
            items.put(item);
        }
        try (FileWriter writer = new FileWriter(manifest)) {
            JSONObject root = new JSONObject();
            root.put("items", items);
            writer.write(root.toString());
        } catch (Exception ignored) {
            // A share that cannot be recorded is lost quietly, like a
            // share to an app that is not listening; nothing crashes.
        }
    }
}
