package com.improvitinerary.app;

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
        super.onCreate(savedInstanceState);
    }
}
