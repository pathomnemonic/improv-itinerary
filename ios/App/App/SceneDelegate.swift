import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = CAPBridgeViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)

        // Home screen quick action that cold started the app (F12,
        // QuickActionBridge): hand the shortcut item to the plugin,
        // which retains the event until the web layer listens.
        if let shortcutItem = connectionOptions.shortcutItem {
            deliverShortcut(shortcutItem)
        }
    }

    func windowScene(_ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) {
        // Home screen quick action tapped while the app is running.
        deliverShortcut(shortcutItem)
        completionHandler(true)
    }

    private func deliverShortcut(_ shortcutItem: UIApplicationShortcutItem) {
        let bridge = (window?.rootViewController as? CAPBridgeViewController)?.bridge
        let plugin = bridge?.plugin(withName: "QuickActionBridge") as? QuickActionBridgePlugin
        plugin?.handleShortcutAction(shortcutItem)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
