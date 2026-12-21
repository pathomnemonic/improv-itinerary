package com.improvitinerary.app;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // App local plugin: the phone's on device model (Gemini Nano via
        // ML Kit) behind the OnDeviceAI bridge the web layer calls.
        registerPlugin(OnDeviceAIPlugin.class);
        // App local plugin: the downloaded bundled small model
        // (LiteRT-LM) behind the BundledModelAI bridge, for phones
        // without a system model.
        registerPlugin(BundledModelAIPlugin.class);
        // App local plugin: the home screen widget's refresh and
        // clear nudge behind the WidgetBridge bridge.
        registerPlugin(WidgetBridgePlugin.class);
        // App local plugin: the watch plan and follow state relay
        // behind the WatchBridge bridge (Wear OS Data Layer).
        registerPlugin(WatchBridgePlugin.class);
        // App local plugin: the ongoing notification for the leave
        // countdown behind the LiveActivityBridge bridge.
        registerPlugin(LiveActivityBridgePlugin.class);
        // App local plugin: the one time per trip photo library scan
        // behind the TripMediaLibrary bridge (gallery import).
        registerPlugin(TripMediaLibraryPlugin.class);
        // App local plugin: the drain for the native share inbox
        // (files and images other apps share into this one).
        registerPlugin(ShareInboxPlugin.class);
        // App local plugin: the lock screen wallpaper setter and
        // daily refresh via WorkManager.
        registerPlugin(WallpaperPlugin.class);
        // App local plugin: document scanning, barcode scanning, and
        // text recognition behind the Scanner bridge (F10, C5).
        registerPlugin(ScannerPlugin.class);
        // App local plugin: the device motion and step counter
        // behind the MotionBridge bridge (F12 sensors).
        registerPlugin(MotionBridgePlugin.class);
        // App local plugin: the system wallet pass add flow
        // behind the WalletPassBridge bridge (F12 sensors).
        registerPlugin(WalletPassBridgePlugin.class);
        // App local plugin: the quick settings tile and shortcut
        // actions behind the QuickActionBridge bridge (F12 sensors).
        registerPlugin(QuickActionBridgePlugin.class);
        // App local plugin: the NFC tap to share and tap to read
        // behind the NfcBridge bridge (F12 sensors).
        registerPlugin(NfcBridgePlugin.class);
        // App local plugin: the app settings opener behind the
        // OpenSettings bridge (the permissions center's way out, F2).
        registerPlugin(OpenSettingsPlugin.class);
        super.onCreate(savedInstanceState);
        // A share that cold started the app: deposit it before the web
        // layer's first drain of the share inbox.
        ShareInboxStore.deposit(this, getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        // A share that arrived while the app was running (singleTask
        // routes it here): deposit it the same way.
        ShareInboxStore.deposit(this, intent);
        setIntent(intent);
    }
}
