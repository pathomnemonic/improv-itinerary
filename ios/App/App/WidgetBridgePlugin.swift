import Capacitor
import Foundation
import WidgetKit

// WidgetBridge: the web layer's bridge to the home screen widget
// (src/services/widget-bridge.ts). The iOS widget reads its
// payload from the App Group container, which the web layer
// cannot write to: the Capacitor Filesystem Data directory is the
// app's own sandbox, not the group container. This plugin is the
// copy step, and the refresh nudge besides:
//
//   publish({json}) -> { written } writes the payload JSON the
//     web layer hands over into glance.json in the App Group
//     container (group.com.improvitinerary.app), then asks
//     WidgetCenter to reload the widget's timelines so the new
//     face shows now, not at the next policy tick.
//   clear() removes that file and reloads, so a sign out takes
//     the previous account's trip off the home screen at once.
//
// Best effort throughout, matching the bridge's contract: when
// the App Group container is unavailable (the app target's group
// entitlement is a native build time step, see
// ios/App/GlanceWidget/README.md), publish resolves
// { written: false } rather than rejecting, and the widget keeps
// showing its placeholder face, never stale data.
//
// BUILD NOTE (Dec 3, 2026): this file has NOT been compiled. This
// environment has no Xcode and no Swift toolchain, the same limit
// the other app local plugins recorded. It follows the
// OnDeviceAIPlugin and BundledModelAIPlugin patterns in this
// target. Two things need checking at build time: that this file
// is a member of the App target (the project lists its files; add
// it in Xcode if it is not picked up), and that Capacitor's
// bridged plugin discovery lists WidgetBridge (if the generated
// registry does not, register the plugin instance from the app's
// view controller instead).

@objc(WidgetBridgePlugin)
public class WidgetBridgePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WidgetBridgePlugin"
    public let jsName = "WidgetBridge"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "publish", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise),
    ]

    private let appGroup = "group.com.improvitinerary.app"
    private let fileName = "glance.json"

    private func glanceFileURL() -> URL? {
        FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: appGroup)?
            .appendingPathComponent(fileName)
    }

    @objc func publish(_ call: CAPPluginCall) {
        guard let json = call.getString("json"), let url = glanceFileURL() else {
            call.resolve(["written": false])
            return
        }
        do {
            try json.write(to: url, atomically: true, encoding: .utf8)
            WidgetCenter.shared.reloadAllTimelines()
            call.resolve(["written": true])
        } catch {
            call.resolve(["written": false])
        }
    }

    @objc func clear(_ call: CAPPluginCall) {
        if let url = glanceFileURL() {
            try? FileManager.default.removeItem(at: url)
        }
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }
}
