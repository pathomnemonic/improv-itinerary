import Capacitor
import Foundation

// BundledModelAI: the iOS side of the bundled small model bridge
// (src/services/bundled-model-native.ts). In this build it honestly
// reports unsupported on iOS, so the web layer never offers the
// download there and parsing behaves exactly as it did before the
// bundled tier existed.
//
// Why: the model's runtime is LiteRT-LM. On Android it is a Maven
// dependency (see BundledModelAIPlugin.kt). On iOS, LiteRT-LM ships
// as a Swift package that must be added to this Xcode project and
// built with Xcode on a Mac; this environment has neither, and an
// unverified Swift integration written blind would be worse than an
// honest unavailable. The Mac step is written down in
// tools/ondevice-score/run-bundled-on-device.md: add the LiteRT-LM
// Swift package (the same route the Capgo LLM plugin documents for
// .litertlm models on iOS), load the downloaded .litertlm file from
// the app's Data directory, and implement generate and sha256 behind
// these same three methods. Devices with Apple Intelligence already
// have the system model tier, which is the primary iOS route.
//
// BUILD NOTE (Nov 30, 2026): this file has NOT been compiled; there
// is no Xcode or Swift toolchain in this environment. It follows the
// OnDeviceAIPlugin.swift shape in this target, and the same plugin
// discovery check applies at the first Mac build.

@objc(BundledModelAIPlugin)
public class BundledModelAIPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BundledModelAIPlugin"
    public let jsName = "BundledModelAI"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isSupported", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "generate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sha256", returnType: CAPPluginReturnPromise),
    ]

    @objc func isSupported(_ call: CAPPluginCall) {
        call.resolve(["supported": false])
    }

    @objc func generate(_ call: CAPPluginCall) {
        call.reject("The bundled model is not available on iOS in this build")
    }

    @objc func sha256(_ call: CAPPluginCall) {
        call.reject("The bundled model is not available on iOS in this build")
    }
}
