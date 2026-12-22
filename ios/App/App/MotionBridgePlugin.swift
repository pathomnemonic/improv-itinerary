import Foundation
import Capacitor
import CoreMotion

@objc(MotionBridgePlugin)
public class MotionBridgePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MotionBridge"
    public let jsName = "MotionBridge"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "startOrientation", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopOrientation", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stepsToday", returnType: CAPPluginReturnPromise)
    ]

    private let motionManager = CMMotionManager()
    private let pedometer = CMPedometer()

    @objc func startOrientation(_ call: CAPPluginCall) {
        guard motionManager.isDeviceMotionAvailable else {
            call.resolve()
            return
        }
        motionManager.deviceMotionUpdateInterval = 1.0 / 30.0
        motionManager.startDeviceMotionUpdates(
            using: .xArbitraryCorrectedZVertical,
            to: .main
        ) { [weak self] motion, _ in
            guard let motion = motion else { return }
            let attitude = motion.attitude
            // Convert radians to degrees matching the DeviceOrientationEvent shape.
            let alpha = attitude.yaw * 180.0 / .pi
            let beta = attitude.pitch * 180.0 / .pi
            let gamma = attitude.roll * 180.0 / .pi
            self?.notifyListeners("orientation", data: [
                "alpha": alpha,
                "beta": beta,
                "gamma": gamma,
                "absolute": true
            ])
        }
        call.resolve()
    }

    @objc func stopOrientation(_ call: CAPPluginCall) {
        motionManager.stopDeviceMotionUpdates()
        call.resolve()
    }

    @objc func stepsToday(_ call: CAPPluginCall) {
        guard CMPedometer.isStepCountingAvailable() else {
            call.resolve(["steps": NSNull()])
            return
        }
        let calendar = Calendar.current
        let startOfDay = calendar.startOfDay(for: Date())
        pedometer.queryPedometerData(from: startOfDay, to: Date()) { data, error in
            if let error = error {
                call.reject("Pedometer error", nil, error)
                return
            }
            if let steps = data?.numberOfSteps {
                call.resolve(["steps": steps.intValue])
            } else {
                call.resolve(["steps": NSNull()])
            }
        }
    }
}
