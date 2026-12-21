package com.equimaps.capacitor_background_geolocation;

import android.content.Context;
import android.location.Location;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileReader;
import java.io.FileWriter;
import java.util.ArrayList;
import java.util.List;

/**
 * Native fix queue store. Appends one JSON object per line to
 * background-geolocation-queue.jsonl in the app's files directory.
 * Each line carries latitude, longitude, accuracy (or null), and
 * time from Location.getTime() (the fix's own time, never the
 * append time). Appends are synchronized on the class so concurrent
 * callbacks cannot interleave a line. drain() reads every line in
 * file order, parses each into an object, deletes the file, and
 * returns the list. A missing or empty file returns an empty list.
 * A line that cannot be parsed is skipped, never fatal.
 */
final class LocationQueue {

    private static final String QUEUE_FILE = "background-geolocation-queue.jsonl";

    private LocationQueue() {}

    private static File queueFile(Context context) {
        return new File(context.getFilesDir(), QUEUE_FILE);
    }

    static synchronized void append(Context context, Location location) {
        try {
            File file = queueFile(context);
            JSONObject obj = new JSONObject();
            obj.put("latitude", location.getLatitude());
            obj.put("longitude", location.getLongitude());
            obj.put("accuracy", location.hasAccuracy() ? location.getAccuracy() : JSONObject.NULL);
            obj.put("time", location.getTime());
            FileWriter writer = new FileWriter(file, true);
            writer.write(obj.toString());
            writer.write("\n");
            writer.close();
        } catch (Exception ignored) {
            // A fix that cannot be queued is lost quietly. The live
            // broadcast still delivers it if the bridge is alive.
        }
    }

    static synchronized List<JSONObject> drain(Context context) {
        List<JSONObject> results = new ArrayList<>();
        File file = queueFile(context);
        if (!file.exists() || file.length() == 0) {
            return results;
        }
        try {
            BufferedReader reader = new BufferedReader(new FileReader(file));
            String line;
            while ((line = reader.readLine()) != null) {
                line = line.trim();
                if (line.isEmpty()) continue;
                try {
                    results.add(new JSONObject(line));
                } catch (Exception ignored) {
                    // Unparseable line: skip, never fatal.
                }
            }
            reader.close();
        } catch (Exception ignored) {
            // If we cannot read, return whatever we have so far.
        }
        // Delete the file after reading.
        try {
            file.delete();
        } catch (Exception ignored) {}
        return results;
    }
}
