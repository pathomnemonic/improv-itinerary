import Capacitor
import Foundation

// ShareInbox: the app side of the native share inbox
// (src/services/share-inbox.ts). The share extension copies files
// and images into the App Group container's shared-inbox folder with
// a manifest; this plugin is the drain:
//
//   takeShared() -> { items } reads the manifest, returns text and
//     url items as they are and file items with their bytes base64
//     encoded, then deletes the inbox, so a share is offered once.
//     With nothing deposited (or no App Group container), it resolves
//     { items: [] } rather than rejecting.
//
// The manifest shape is shared with the extension and with Android:
//   { "items": [ { "kind": "text", "text": ... },
//                { "kind": "url", "url": ... },
//                { "kind": "file", "fileName": ..., "mimeType": ... } ] }
// with the files themselves in shared-inbox/files/.
//
// BUILD NOTE (Dec 4, 2026): this file has NOT been compiled. This
// environment has no Xcode and no Swift toolchain, the same limit the
// other app local plugins recorded. It follows the WidgetBridgePlugin
// pattern in this target and is listed in the project beside it; it
// must be built with the Apple toolchain before it can be trusted.

@objc(ShareInboxPlugin)
public class ShareInboxPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ShareInboxPlugin"
    public let jsName = "ShareInbox"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "takeShared", returnType: CAPPluginReturnPromise),
    ]

    private let appGroup = "group.com.improvitinerary.app"
    private let inboxFolder = "shared-inbox"

    @objc func takeShared(_ call: CAPPluginCall) {
        guard let inbox = FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: appGroup)?
            .appendingPathComponent(inboxFolder, isDirectory: true)
        else {
            call.resolve(["items": []])
            return
        }
        let manifestURL = inbox.appendingPathComponent("inbox.json")
        guard let data = try? Data(contentsOf: manifestURL),
              let parsed = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let entries = parsed["items"] as? [[String: Any]]
        else {
            call.resolve(["items": []])
            return
        }
        let filesDir = inbox.appendingPathComponent("files", isDirectory: true)
        var items: [[String: Any]] = []
        for entry in entries {
            guard let kind = entry["kind"] as? String else { continue }
            switch kind {
            case "text":
                if let text = entry["text"] as? String {
                    items.append(["kind": "text", "text": text])
                }
            case "url":
                if let url = entry["url"] as? String {
                    items.append(["kind": "url", "url": url])
                }
            case "file":
                guard let name = entry["fileName"] as? String,
                      let bytes = try? Data(contentsOf: filesDir.appendingPathComponent(name))
                else { continue }
                items.append([
                    "kind": "file",
                    "name": name,
                    "mimeType": (entry["mimeType"] as? String) ?? "application/octet-stream",
                    "base64": bytes.base64EncodedString(),
                ])
            default:
                continue
            }
        }
        // The drain is the delivery: a share is offered once.
        try? FileManager.default.removeItem(at: inbox)
        call.resolve(["items": items])
    }
}
