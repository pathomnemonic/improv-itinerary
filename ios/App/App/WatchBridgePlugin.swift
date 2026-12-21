import Capacitor
import Foundation
import WatchConnectivity

// WatchBridge: the web layer's bridge to the watch companion
// (src/services/watch-bridge.ts). The iOS half uses WCSession
// to relay the plan and follow state to a paired Apple Watch.
//
// Methods:
//   publish({json}) -> { written }  sends the plan JSON via
//     updateApplicationContext under the "plan" key.
//   clear()  sends an empty application context.
//   publishFollow({json}) -> { written }  sends the follow
//     state under the "follow" key.
//   clearFollow()  removes the follow key.
//   sendHaptic({name})  sends a haptic word as a live message.
//   isReachable() -> { reachable }  whether the watch session
//     is reachable right now.
//
// BUILD NOTE (Dec 21, 2026): this file has NOT been compiled.
// This environment has no Xcode and no Swift toolchain, the
// same limit the other app local plugins recorded. It follows
// the WidgetBridgePlugin pattern in this target.

@objc(WatchBridgePlugin)
public class WatchBridgePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WatchBridgePlugin"
    public let jsName = "WatchBridge"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "publish", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "publishFollow", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearFollow", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sendHaptic", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "isReachable", returnType: CAPPluginReturnPromise),
    ]

    private var sessionDelegate: WatchSessionDelegate?

    override public func load() {
        if WCSession.isSupported() {
            let delegate = WatchSessionDelegate()
            sessionDelegate = delegate
            let session = WCSession.default
            session.delegate = delegate
            session.activate()
        }
    }

    @objc func publish(_ call: CAPPluginCall) {
        guard let json = call.getString("json") else {
            call.resolve(["written": false])
            return
        }
        guard WCSession.isSupported() else {
            call.resolve(["written": false])
            return
        }
        let session = WCSession.default
        guard session.activationState == .activated,
              session.isPaired,
              session.isWatchAppInstalled else {
            call.resolve(["written": false])
            return
        }
        do {
            var context = session.applicationContext
            context["plan"] = json
            try session.updateApplicationContext(context)
            call.resolve(["written": true])
        } catch {
            call.resolve(["written": false])
        }
    }

    @objc func clear(_ call: CAPPluginCall) {
        if WCSession.isSupported() {
            let session = WCSession.default
            if session.activationState == .activated {
                try? session.updateApplicationContext([:])
            }
        }
        call.resolve()
    }

    @objc func publishFollow(_ call: CAPPluginCall) {
        guard let json = call.getString("json") else {
            call.resolve(["written": false])
            return
        }
        guard WCSession.isSupported() else {
            call.resolve(["written": false])
            return
        }
        let session = WCSession.default
        guard session.activationState == .activated,
              session.isPaired,
              session.isWatchAppInstalled else {
            call.resolve(["written": false])
            return
        }
        do {
            var context = session.applicationContext
            context["follow"] = json
            try session.updateApplicationContext(context)
            call.resolve(["written": true])
        } catch {
            call.resolve(["written": false])
        }
    }

    @objc func clearFollow(_ call: CAPPluginCall) {
        if WCSession.isSupported() {
            let session = WCSession.default
            if session.activationState == .activated {
                var context = session.applicationContext
                context.removeValue(forKey: "follow")
                try? session.updateApplicationContext(context)
            }
        }
        call.resolve()
    }

    @objc func sendHaptic(_ call: CAPPluginCall) {
        guard let name = call.getString("name") else {
            call.resolve()
            return
        }
        if WCSession.isSupported() {
            let session = WCSession.default
            if session.isReachable {
                session.sendMessage(["haptic": name], replyHandler: nil, errorHandler: nil)
            }
        }
        call.resolve()
    }

    @objc func isReachable(_ call: CAPPluginCall) {
        if WCSession.isSupported() {
            call.resolve(["reachable": WCSession.default.isReachable])
        } else {
            call.resolve(["reachable": false])
        }
    }
}

class WatchSessionDelegate: NSObject, WCSessionDelegate {
    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {}
    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) {
        session.activate()
    }
}
