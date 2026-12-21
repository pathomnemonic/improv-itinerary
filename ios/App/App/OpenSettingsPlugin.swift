import Capacitor

// OpenSettings: the native half of the OpenSettings bridge in
// src/services/permissions-capacitor.ts. Opens this app's own page in
// the Settings app, where a denied permission is changed.
//
// BUILD NOTE (Dec 21, 2026): this file has NOT been compiled. This
// environment has no Xcode and no Swift toolchain, the same limit the
// other app local plugins recorded. It follows the TripMediaLibraryPlugin
// pattern in this target and must be built with the Apple toolchain
// before it can be trusted.

@objc(OpenSettingsPlugin)
public class OpenSettingsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "OpenSettingsPlugin"
    public let jsName = "OpenSettings"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise)
    ]

    @objc func open(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openSettingsURLString) else {
                call.resolve()
                return
            }
            UIApplication.shared.open(url, options: [:]) { _ in
                call.resolve()
            }
        }
    }
}
