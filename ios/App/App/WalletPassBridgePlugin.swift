import Foundation
import Capacitor
import PassKit

@objc(WalletPassBridgePlugin)
public class WalletPassBridgePlugin: CAPPlugin, CAPBridgedPlugin, PKAddPassesViewControllerDelegate {
    public let identifier = "WalletPassBridge"
    public let jsName = "WalletPassBridge"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "addPkpass", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "addGoogleJwt", returnType: CAPPluginReturnPromise)
    ]

    private var pendingPass: PKPass?
    private var pendingCall: CAPPluginCall?

    @objc func addPkpass(_ call: CAPPluginCall) {
        guard let base64 = call.getString("base64"),
              let data = Data(base64Encoded: base64) else {
            call.resolve(["accepted": false])
            return
        }
        guard let pass = try? PKPass(data: data) else {
            call.resolve(["accepted": false])
            return
        }
        // Already in the wallet: the system holds this pass.
        if PKPassLibrary().containsPass(pass) {
            call.resolve(["accepted": true])
            return
        }
        guard let addController = PKAddPassesViewController(pass: pass) else {
            call.resolve(["accepted": false])
            return
        }
        // Settlement repair: as delivered, the plugin resolved
        // accepted true when the sheet was presented, before the
        // traveler decided. The answer now waits for the sheet's
        // delegate finish and reports whether the pass library
        // actually holds the pass, so true means the system accepted
        // it, as the port promises.
        pendingPass = pass
        pendingCall = call
        addController.delegate = self
        DispatchQueue.main.async { [weak self] in
            guard let self = self, let presenter = self.bridge?.viewController else {
                self?.pendingCall?.resolve(["accepted": false])
                self?.pendingPass = nil
                self?.pendingCall = nil
                return
            }
            presenter.present(addController, animated: true)
        }
    }

    public func addPassesViewControllerDidFinish(_ controller: PKAddPassesViewController) {
        let accepted = pendingPass.map { PKPassLibrary().containsPass($0) } ?? false
        controller.dismiss(animated: true)
        pendingCall?.resolve(["accepted": accepted])
        pendingPass = nil
        pendingCall = nil
    }

    @objc func addGoogleJwt(_ call: CAPPluginCall) {
        // Google Wallet JWT is an Android only path.
        call.resolve(["accepted": false])
    }
}
