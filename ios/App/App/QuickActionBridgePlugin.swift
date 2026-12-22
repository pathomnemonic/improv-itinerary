import Foundation
import Capacitor
import Intents

@objc(QuickActionBridgePlugin)
public class QuickActionBridgePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "QuickActionBridge"
    public let jsName = "QuickActionBridge"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "register", returnType: CAPPluginReturnPromise)
    ]

    @objc func register(_ call: CAPPluginCall) {
        guard let actions = call.getArray("actions") as? [JSObject] else {
            call.resolve()
            return
        }

        var shortcutItems: [UIApplicationShortcutItem] = []
        for action in actions {
            guard let id = action["id"] as? String,
                  let title = action["title"] as? String else { continue }
            shortcutItems.append(
                UIApplicationShortcutItem(
                    type: id,
                    localizedTitle: title
                )
            )
            // Donate to Siri so the traveler's voice queries reach the app.
            if #available(iOS 12.0, *) {
                let activity = NSUserActivity(activityType: "com.improvitinerary.app.action.\(id)")
                activity.title = title
                activity.isEligibleForSearch = true
                activity.isEligibleForPrediction = true
                activity.suggestedInvocationPhrase = title
                activity.becomeCurrent()
            }
        }
        DispatchQueue.main.async {
            UIApplication.shared.shortcutItems = shortcutItems
        }
        call.resolve()
    }

    /// Called from the scene delegate when a shortcut is tapped.
    /// Settlement wiring: the delivered file named the app delegate
    /// as the caller, but this app is scene based, so the scene
    /// delegate is the route (see SceneDelegate.swift). The event is
    /// retained until consumed, so a tap that cold starts the app is
    /// still delivered when the web layer attaches its first
    /// listener.
    public func handleShortcutAction(_ shortcutItem: UIApplicationShortcutItem) {
        notifyListeners("quickAction", data: ["actionId": shortcutItem.type], retainUntilConsumed: true)
    }
}
