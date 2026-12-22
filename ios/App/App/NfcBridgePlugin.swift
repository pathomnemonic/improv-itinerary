import Foundation
import Capacitor
import CoreNFC

@objc(NfcBridgePlugin)
public class NfcBridgePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NfcBridge"
    public let jsName = "NfcBridge"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "shareText", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readText", returnType: CAPPluginReturnPromise)
    ]

    @objc func shareText(_ call: CAPPluginCall) {
        // iOS has no route to write an NDEF text record to another phone.
        call.resolve(["written": false])
    }

    @objc func readText(_ call: CAPPluginCall) {
        guard NFCNDEFReaderSession.readingAvailable else {
            call.resolve(["text": NSNull()])
            return
        }
        let delegate = NfcReadDelegate(call: call)
        let session = NFCNDEFReaderSession(delegate: delegate, queue: nil, invalidateAfterFirstRead: true)
        // Keep a strong reference to the delegate for the session's lifetime.
        objc_setAssociatedObject(session, "delegate", delegate, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
        session.alertMessage = "Hold your device near the tag to read."
        session.begin()
    }
}

private class NfcReadDelegate: NSObject, NFCNDEFReaderSessionDelegate {
    private let call: CAPPluginCall
    private var resolved = false

    init(call: CAPPluginCall) {
        self.call = call
    }

    func readerSession(_ session: NFCNDEFReaderSession, didInvalidateWithError error: Error) {
        guard !resolved else { return }
        resolved = true
        call.resolve(["text": NSNull()])
    }

    func readerSession(_ session: NFCNDEFReaderSession, didDetectNDEFs messages: [NFCNDEFMessage]) {
        guard !resolved else { return }
        for message in messages {
            for record in message.records {
                if record.typeNameFormat == .nfcWellKnown,
                   let type = String(data: record.type, encoding: .utf8), type == "T" {
                    // NDEF text record: first byte is the language code length.
                    let payload = record.payload
                    guard payload.count > 0 else { continue }
                    let langLen = Int(payload[0] & 0x3F)
                    guard payload.count > langLen + 1 else { continue }
                    let textData = payload.subdata(in: (langLen + 1)..<payload.count)
                    if let text = String(data: textData, encoding: .utf8), !text.isEmpty {
                        resolved = true
                        call.resolve(["text": text])
                        session.invalidate()
                        return
                    }
                }
            }
        }
        resolved = true
        call.resolve(["text": NSNull()])
        session.invalidate()
    }
}
