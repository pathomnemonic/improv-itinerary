import Capacitor
import Foundation
import Photos
import PhotosUI
import UniformTypeIdentifiers

// TripMediaLibrary: the native half of the web layer's photo library
// seam (src/services/media-library.ts). The gallery import is a one
// time scan per trip, started by the traveler: this plugin lists the
// photos taken inside the trip's window with their capture time and
// position, and reads the bytes only for the photos the traveler
// keeps in the review. Photos never leave the device from here; the
// web layer attaches the kept ones to trip items locally.
//
//   requestPermission() -> { granted } asks for read access to the
//     photo library (limited access counts as granted: the scan then
//     sees only the photos the traveler picked).
//   list({from, to, limit}) -> { assets } where from and to are local
//     wall clock strings "YYYY-MM-DDTHH:mm:ss" and each asset carries
//     id, name, takenAt (same wall clock format), and lat/lng when
//     the photo carries a position.
//   read({id}) -> { base64, mimeType } the photo's bytes, fetched
//     only for kept photos.
//   pick({multiple}) -> { assets } opens the system photo picker
//     (PHPickerViewController). No library permission is requested
//     for a pick.
//
// BUILD NOTE (Dec 4, 2026): this file has NOT been compiled. This
// environment has no Xcode and no Swift toolchain, the same limit the
// other app local plugins recorded. It follows the WidgetBridgePlugin
// pattern in this target and is listed in the project beside it; it
// must be built with the Apple toolchain before it can be trusted.

@objc(TripMediaLibraryPlugin)
public class TripMediaLibraryPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TripMediaLibraryPlugin"
    public let jsName = "TripMediaLibrary"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "requestPermission", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "list", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pick", returnType: CAPPluginReturnPromise),
    ]

    private var pickCall: CAPPluginCall?

    private func wallClockFormatter() -> DateFormatter {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone.current
        f.dateFormat = "yyyy-MM-dd'T'HH:mm:ss"
        return f
    }

    @objc func requestPermission(_ call: CAPPluginCall) {
        PHPhotoLibrary.requestAuthorization(for: .readWrite) { status in
            call.resolve(["granted": status == .authorized || status == .limited])
        }
    }

    @objc func list(_ call: CAPPluginCall) {
        guard let fromText = call.getString("from"), let toText = call.getString("to") else {
            call.reject("list needs from and to")
            return
        }
        let formatter = wallClockFormatter()
        guard let from = formatter.date(from: fromText), let to = formatter.date(from: toText) else {
            call.reject("list could not read the from and to dates")
            return
        }
        let limit = call.getInt("limit") ?? 400
        let options = PHFetchOptions()
        options.predicate = NSPredicate(format: "creationDate >= %@ AND creationDate <= %@", from as NSDate, to as NSDate)
        options.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: true)]
        options.fetchLimit = limit
        let result = PHAsset.fetchAssets(with: .image, options: options)
        var assets: [[String: Any]] = []
        result.enumerateObjects { asset, _, _ in
            var entry: [String: Any] = ["id": asset.localIdentifier]
            if let resource = PHAssetResource.assetResources(for: asset).first {
                entry["name"] = resource.originalFilename
            }
            if let taken = asset.creationDate {
                entry["takenAt"] = formatter.string(from: taken)
            }
            if let location = asset.location {
                entry["lat"] = location.coordinate.latitude
                entry["lng"] = location.coordinate.longitude
            }
            assets.append(entry)
        }
        call.resolve(["assets": assets])
    }

    @objc func read(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else {
            call.reject("read needs an id")
            return
        }
        let result = PHAsset.fetchAssets(withLocalIdentifiers: [id], options: nil)
        guard let asset = result.firstObject else {
            call.reject("read found no photo with that id")
            return
        }
        let options = PHImageRequestOptions()
        options.isNetworkAccessAllowed = true
        options.deliveryMode = .highQualityFormat
        PHImageManager.default().requestImageDataAndOrientation(for: asset, options: options) { data, dataUTI, _, _ in
            guard let data = data else {
                call.reject("read could not load the photo")
                return
            }
            var mime = "image/jpeg"
            if let dataUTI = dataUTI, let type = UTType(dataUTI), let preferred = type.preferredMIMEType {
                mime = preferred
            }
            call.resolve(["base64": data.base64EncodedString(), "mimeType": mime])
        }
    }

    // -----------------------------------------------------------------------
    // pick: PHPickerViewController (system photo picker, no permission needed)
    // -----------------------------------------------------------------------

    @objc func pick(_ call: CAPPluginCall) {
        let multiple = call.getBool("multiple") ?? false
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            self.pickCall = call
            var config = PHPickerConfiguration()
            config.filter = .images
            config.selectionLimit = multiple ? 0 : 1  // 0 = unlimited
            config.preferredAssetRepresentationMode = .current
            let picker = PHPickerViewController(configuration: config)
            picker.delegate = self
            self.bridge?.viewController?.present(picker, animated: true)
        }
    }
}

// MARK: - PHPickerViewControllerDelegate

extension TripMediaLibraryPlugin: PHPickerViewControllerDelegate {
    public func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        guard let call = pickCall else { return }
        pickCall = nil

        if results.isEmpty {
            call.resolve(["assets": [] as [[String: Any]]])
            return
        }

        let formatter = wallClockFormatter()
        var assets: [[String: Any]] = []
        let group = DispatchGroup()

        for result in results {
            // Try to get the PHAsset for metadata (location, date).
            var entry: [String: Any] = [:]
            if let assetId = result.assetIdentifier {
                entry["id"] = assetId
                let fetchResult = PHAsset.fetchAssets(withLocalIdentifiers: [assetId], options: nil)
                if let asset = fetchResult.firstObject {
                    if let resource = PHAssetResource.assetResources(for: asset).first {
                        entry["name"] = resource.originalFilename
                    }
                    if let taken = asset.creationDate {
                        entry["takenAt"] = formatter.string(from: taken)
                    }
                    if let location = asset.location {
                        entry["lat"] = location.coordinate.latitude
                        entry["lng"] = location.coordinate.longitude
                    }
                }
            } else {
                entry["id"] = UUID().uuidString
            }
            assets.append(entry)
        }

        call.resolve(["assets": assets])
    }
}
