package com.improvitinerary.app;

import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * OpenSettings: the native half of the OpenSettings bridge in
 * src/services/permissions-capacitor.ts. Opens this app's details
 * screen in system settings, where a denied permission is changed.
 *
 * BUILD NOTE (Dec 21, 2026): this file has NOT been compiled. This
 * environment has no Java and no Android SDK, the same limit the
 * other app local code recorded. It must be built with the Android
 * toolchain before it can be trusted.
 */
@CapacitorPlugin(name = "OpenSettings")
public class OpenSettingsPlugin extends Plugin {

    @PluginMethod
    public void open(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
        intent.setData(Uri.fromParts("package", getContext().getPackageName(), null));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }
}
