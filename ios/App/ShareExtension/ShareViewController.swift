import UIKit
import UniformTypeIdentifiers

// ShareExtension: the receive half of the native share inbox
// (src/services/share-inbox.ts). The Web Share Target carries text
// and links only, so this extension is how files and images shared
// from other apps reach a trip: it copies what it was handed into
// the App Group container's shared-inbox folder with a small
// manifest, opens the app on its share route, and the app's
// ShareInbox plugin drains the inbox once, into the same review the
// web share lands on. Nothing is added to any trip by the share
// itself; the traveler confirms in the app, as with every import.
//
// Manifest (shared-inbox/inbox.json), the same shape the Android
// side writes:
//   { "items": [
//       { "kind": "text", "text": "..." },
//       { "kind": "url", "url": "https://..." },
//       { "kind": "file", "fileName": "booking.eml", "mimeType": "message/rfc822" }
//   ] }
// Files themselves sit in shared-inbox/files/ under their own names.
//
// BUILD NOTE (Dec 4, 2026): this file has NOT been compiled. This
// environment has no Xcode and no Swift toolchain, the same limit the
// other app local extensions recorded. The target is added to the
// project at build time by scripts/ios/add_share_extension.rb (the
// GlanceWidget pattern); it must be built with the Apple toolchain
// before it can be trusted.

final class ShareViewController: UIViewController {
    private let appGroup = "group.com.improvitinerary.app"
    private let inboxFolder = "shared-inbox"

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .clear
        Task {
            await deposit()
            openApp()
            extensionContext?.completeRequest(returningItems: [], completionHandler: nil)
        }
    }

    private func inboxURL() -> URL? {
        FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: appGroup)?
            .appendingPathComponent(inboxFolder, isDirectory: true)
    }

    private func deposit() async {
        guard let inbox = inboxURL() else { return }
        let filesDir = inbox.appendingPathComponent("files", isDirectory: true)
        try? FileManager.default.createDirectory(at: filesDir, withIntermediateDirectories: true)

        var items: [[String: Any]] = []
        let inputItems = (extensionContext?.inputItems as? [NSExtensionItem]) ?? []
        for input in inputItems {
            for provider in input.attachments ?? [] {
                if let item = await loadFile(provider, into: filesDir) {
                    items.append(item)
                } else if let item = await loadTextOrURL(provider) {
                    items.append(item)
                }
            }
        }
        guard !items.isEmpty else { return }

        // Merge behind anything an earlier share left undrained.
        let manifestURL = inbox.appendingPathComponent("inbox.json")
        if let data = try? Data(contentsOf: manifestURL),
           let existing = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
           let existingItems = existing["items"] as? [[String: Any]] {
            items = existingItems + items
        }
        if let data = try? JSONSerialization.data(withJSONObject: ["items": items]) {
            try? data.write(to: manifestURL, options: .atomic)
        }
    }

    /// A file (or an image delivered as data): copied into the inbox,
    /// answered with its manifest entry. Nil when the provider holds
    /// no file, so the caller can try it as text instead.
    private func loadFile(_ provider: NSItemProvider, into filesDir: URL) async -> [String: Any]? {
        let fileTypes: [UTType] = [.fileURL, .image, .pdf, .data]
        guard let type = fileTypes.first(where: { provider.hasItemConformingToTypeIdentifier($0.identifier) }) else {
            return nil
        }
        let object: NSSecureCoding? = await withCheckedContinuation { continuation in
            provider.loadItem(forTypeIdentifier: type.identifier, options: nil) { value, _ in
                continuation.resume(returning: value)
            }
        }
        switch object {
        case let url as URL where url.isFileURL:
            let name = url.lastPathComponent.isEmpty ? "shared-file" : url.lastPathComponent
            let dest = filesDir.appendingPathComponent(name)
            try? FileManager.default.removeItem(at: dest)
            do {
                try FileManager.default.copyItem(at: url, to: dest)
            } catch {
                return nil
            }
            return ["kind": "file", "fileName": name, "mimeType": mimeType(for: name, fallback: type)]
        case let image as UIImage:
            let name = "shared-photo-\(UUID().uuidString).jpg"
            guard let data = image.jpegData(compressionQuality: 0.9) else { return nil }
            do {
                try data.write(to: filesDir.appendingPathComponent(name), options: .atomic)
            } catch {
                return nil
            }
            return ["kind": "file", "fileName": name, "mimeType": "image/jpeg"]
        case let data as Data:
            let ext = type.preferredFilenameExtension ?? "bin"
            let name = "shared-file-\(UUID().uuidString).\(ext)"
            do {
                try data.write(to: filesDir.appendingPathComponent(name), options: .atomic)
            } catch {
                return nil
            }
            return ["kind": "file", "fileName": name, "mimeType": type.preferredMIMEType ?? "application/octet-stream"]
        default:
            return nil
        }
    }

    private func loadTextOrURL(_ provider: NSItemProvider) async -> [String: Any]? {
        if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
            let object: NSSecureCoding? = await withCheckedContinuation { continuation in
                provider.loadItem(forTypeIdentifier: UTType.url.identifier, options: nil) { value, _ in
                    continuation.resume(returning: value)
                }
            }
            if let url = object as? URL, !url.isFileURL {
                return ["kind": "url", "url": url.absoluteString]
            }
        }
        if provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
            let object: NSSecureCoding? = await withCheckedContinuation { continuation in
                provider.loadItem(forTypeIdentifier: UTType.plainText.identifier, options: nil) { value, _ in
                    continuation.resume(returning: value)
                }
            }
            if let text = object as? String, !text.isEmpty {
                return ["kind": "text", "text": text]
            }
        }
        return nil
    }

    private func mimeType(for name: String, fallback: UTType) -> String {
        let ext = (name as NSString).pathExtension
        if !ext.isEmpty, let type = UTType(filenameExtension: ext), let mime = type.preferredMIMEType {
            return mime
        }
        return fallback.preferredMIMEType ?? "application/octet-stream"
    }

    /// Opens the app on its share route, where the inbox is drained.
    /// Extensions cannot call UIApplication.open directly, so this
    /// walks the responder chain to it, the established route.
    private func openApp() {
        guard let url = URL(string: "com.improvitinerary.app://x/share-target") else { return }
        var responder: UIResponder? = self
        let selector = NSSelectorFromString("openURL:")
        while let current = responder {
            if current.responds(to: selector) {
                _ = current.perform(selector, with: url)
                return
            }
            responder = current.next
        }
    }
}
