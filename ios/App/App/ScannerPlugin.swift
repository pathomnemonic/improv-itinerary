import Capacitor
import Foundation
import UIKit
import Vision
import VisionKit

// Scanner: the native half of the web layer's ScannerPort and LiveTextPort
// (src/services/capabilities.ts). Document scanning uses VNDocumentCameraViewController,
// barcode scanning uses DataScannerViewController (iOS 16 and later), and text
// recognition uses Vision VNRecognizeTextRequest. Everything runs on the device;
// no image leaves.
//
// BUILD NOTE: this file has NOT been compiled. This environment has no Xcode
// and no Swift toolchain, the same limit the other app local plugins recorded.
// It follows the TripMediaLibraryPlugin pattern in this target and must be
// built with the Apple toolchain before it can be trusted.

@objc(ScannerPlugin)
public class ScannerPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ScannerPlugin"
    public let jsName = "Scanner"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "scanDocument", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "scanCode", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readFrame", returnType: CAPPluginReturnPromise),
    ]

    private var scanCall: CAPPluginCall?

    // -----------------------------------------------------------------------
    // scanDocument: VNDocumentCameraViewController
    // -----------------------------------------------------------------------

    @objc func scanDocument(_ call: CAPPluginCall) {
        guard VNDocumentCameraViewController.isSupported else {
            call.resolve([:])  // null to the bridge
            return
        }
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            self.scanCall = call
            let vc = VNDocumentCameraViewController()
            vc.delegate = self
            self.bridge?.viewController?.present(vc, animated: true)
        }
    }

    // -----------------------------------------------------------------------
    // scanCode: DataScannerViewController (iOS 16 and later)
    // -----------------------------------------------------------------------

    @objc func scanCode(_ call: CAPPluginCall) {
        // VisionKit does not provide a standalone barcode scanning UI on iOS
        // the way ML Kit does on Android. Use the AVCaptureSession path or
        // DataScannerViewController on iOS 16+.
        if #available(iOS 16.0, *) {
            guard DataScannerViewController.isSupported,
                  DataScannerViewController.isAvailable else {
                call.resolve([:])  // null to the bridge
                return
            }
            DispatchQueue.main.async { [weak self] in
                guard let self = self else { return }
                self.scanCall = call
                let scanner = DataScannerViewController(
                    recognizedDataTypes: [.barcode()],
                    isHighlightingEnabled: true
                )
                scanner.delegate = self
                self.bridge?.viewController?.present(scanner, animated: true) {
                    try? scanner.startScanning()
                }
            }
        } else {
            // Below iOS 16: no live barcode scanner UI available without AVFoundation
            // boilerplate. Report unavailable; stated in (c).
            call.resolve([:])
        }
    }

    // -----------------------------------------------------------------------
    // readFrame: Vision VNRecognizeTextRequest
    // -----------------------------------------------------------------------

    @objc func readFrame(_ call: CAPPluginCall) {
        guard let base64 = call.getString("base64"),
              let data = Data(base64Encoded: base64),
              let image = UIImage(data: data),
              let cgImage = image.cgImage else {
            call.reject("readFrame needs a base64 image")
            return
        }
        let imgW = CGFloat(cgImage.width)
        let imgH = CGFloat(cgImage.height)
        let request = VNRecognizeTextRequest { req, error in
            guard let observations = req.results as? [VNRecognizedTextObservation] else {
                call.reject("This device cannot read text from a photo.")
                return
            }
            var blocks: [[String: Any]] = []
            var allText: [String] = []
            // Sort top to bottom, left to right (reading order).
            let sorted = observations.sorted { a, b in
                let ay = 1.0 - a.boundingBox.origin.y - a.boundingBox.height
                let by = 1.0 - b.boundingBox.origin.y - b.boundingBox.height
                let tol = max(a.boundingBox.height, b.boundingBox.height) / 2.0
                if abs(ay - by) > tol { return ay < by }
                return a.boundingBox.origin.x < b.boundingBox.origin.x
            }
            for obs in sorted {
                guard let candidate = obs.topCandidates(1).first else { continue }
                let text = candidate.string
                if text.trimmingCharacters(in: .whitespaces).isEmpty { continue }
                allText.append(text)
                // Vision returns normalized coordinates with origin at bottom left.
                // Convert to pixel coordinates with origin at top left.
                let box = obs.boundingBox
                let x = box.origin.x * imgW
                let y = (1.0 - box.origin.y - box.height) * imgH
                let w = box.width * imgW
                let h = box.height * imgH
                blocks.append([
                    "text": text,
                    "x": Int(round(x)),
                    "y": Int(round(y)),
                    "w": Int(round(w)),
                    "h": Int(round(h)),
                ])
            }
            call.resolve([
                "text": allText.joined(separator: "\n"),
                "blocks": blocks,
            ])
        }
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = true
        let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                try handler.perform([request])
            } catch {
                call.reject("This device cannot read text from a photo.")
            }
        }
    }
}

// MARK: - VNDocumentCameraViewControllerDelegate

extension ScannerPlugin: VNDocumentCameraViewControllerDelegate {
    public func documentCameraViewController(
        _ controller: VNDocumentCameraViewController,
        didFinishWith scan: VNDocumentCameraScan
    ) {
        controller.dismiss(animated: true)
        guard let call = scanCall else { return }
        scanCall = nil
        guard scan.pageCount > 0 else {
            call.resolve([:])
            return
        }
        let image = scan.imageOfPage(at: 0)
        guard let data = image.jpegData(compressionQuality: 0.9) else {
            call.resolve([:])
            return
        }
        call.resolve([
            "base64": data.base64EncodedString(),
            "mimeType": "image/jpeg",
            // VisionKit does not expose document corners; corners absent.
        ])
    }

    public func documentCameraViewControllerDidCancel(
        _ controller: VNDocumentCameraViewController
    ) {
        controller.dismiss(animated: true)
        let call = scanCall
        scanCall = nil
        call?.resolve([:])  // null to the bridge
    }

    public func documentCameraViewController(
        _ controller: VNDocumentCameraViewController,
        didFailWithError error: Error
    ) {
        controller.dismiss(animated: true)
        let call = scanCall
        scanCall = nil
        call?.reject(error.localizedDescription)
    }
}

// MARK: - DataScannerViewControllerDelegate (iOS 16+)

@available(iOS 16.0, *)
extension ScannerPlugin: DataScannerViewControllerDelegate {
    public func dataScanner(
        _ scanner: DataScannerViewController,
        didAdd addedItems: [RecognizedItem],
        allItems: [RecognizedItem]
    ) {
        for item in addedItems {
            if case .barcode(let barcode) = item {
                scanner.stopScanning()
                scanner.dismiss(animated: true)
                guard let call = scanCall else { return }
                scanCall = nil
                let format = barcode.observation.symbology.rawValue
                let text = barcode.observation.payloadStringValue ?? ""
                call.resolve(["format": format, "text": text])
                return
            }
        }
    }

    public func dataScannerDidCancel(_ scanner: DataScannerViewController) {
        scanner.dismiss(animated: true)
        let call = scanCall
        scanCall = nil
        call?.resolve([:])
    }
}
