# Glance widget (iOS): native build time steps

The widget source in this folder is complete: `GlanceWidget.swift`
(WidgetKit timeline, view, and `@main` widget), `Info.plist`, and
`GlanceWidget.entitlements`. What remains cannot be done from the
web layer or verified without Xcode, and is deliberately not
faked here:

1. In Xcode, add a Widget Extension target named `GlanceWidget`
   to the App project (bundle id `com.improvitinerary.app.GlanceWidget`),
   pointing at the files in this folder rather than the generated
   stubs. This edits `App.xcodeproj/project.pbxproj`, which no
   tool in this repo's pipeline can compile check, so it is a
   human at build time step.
2. Register the App Group `group.com.improvitinerary.app` on both
   the app id and the widget id in the Apple Developer portal
   (Certificates, Identifiers and Profiles), and add the same
   group to the App target's entitlements. Portal registration is
   an account holder step; the widget's own entitlements file is
   already in this folder.
3. Teach the app target to publish into the App Group container:
   the web layer's widget bridge (src/services/widget-bridge.ts)
   writes `glance.json` through the Capacitor Filesystem Data
   directory, which on iOS is the app's own sandbox, not the
   group container. The native writer now exists:
   `ios/App/App/WidgetBridgePlugin.swift`, a Capacitor plugin in
   the BundledModelAIPlugin pattern that receives the payload
   JSON from the bridge, writes it into the group container, and
   calls `WidgetCenter.shared.reloadAllTimelines()` (and removes
   the file on the bridge's clear, which sign out calls). The
   file was added to the App target's Sources in project.pbxproj
   on Dec 3, 2026 (panel settlement fix pass); what remains at
   build time is confirming that the bridged plugin registry
   lists WidgetBridge. Until the entitlement in step 2 lands, its
   writes report not written and the widget shows its
   placeholder face, never stale data.
4. Build and run once on a device or simulator, add the widget
   to the home screen, and confirm it renders the published
   payload. No store submission step is involved beyond the
   normal build.
