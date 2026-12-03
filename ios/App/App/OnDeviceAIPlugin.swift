import Capacitor
import Foundation

#if canImport(FoundationModels)
import FoundationModels
#endif

// OnDeviceAI: the web layer's bridge to Apple's on device foundation
// model through the Foundation Models framework (iOS 26). No model
// weights ship in the app; the system serves its model on devices with
// Apple Intelligence enabled (iPhone 15 Pro and later) and reports it
// unavailable everywhere else, including every OS below iOS 26, where
// this file compiles to the same unavailable answers behind the
// availability guards.
//
// Methods mirror the TypeScript interface in src/services/ondevice-ai.ts:
//   getAvailability() -> { status: available|downloadable|downloading|unavailable }
//   downloadModel()   -> { status } (see the note on downloadModel)
//   generate({prompt}) -> { text } the model's reply, shaped as the
//                        JSON the web layer's reply parsers expect
//
// Guided generation is the iOS difference from Android: the model
// fills the @Generable structs below, whose fields mirror the two
// extraction schemas in src/parse/model-grounding.ts, and this plugin
// serializes them into exactly the reply shapes the web layer already
// parses ({"bookings": [...]} for a booking prompt, {"changes": [...]}
// for a disruption prompt, told apart by the <confirmation> versus
// <message> fence the web layer wraps the text in). The web layer then
// parses and grounds every candidate against the source text exactly
// as it does for Android: the model's word alone imports nothing, on
// either platform.
//
// BUILD NOTE (spike, Nov 30, 2026): this file has NOT been compiled.
// The build environment for this spike has no Xcode and no Swift
// toolchain. It must be built with Xcode 26 on a Mac before it can be
// trusted, and two things need checking there: (1) that the app target
// discovers this plugin (Capacitor 8 scans the app target for
// CAPBridgedPlugin conformances; if the generated registry does not
// list OnDeviceAI, register the plugin instance from the app's view
// controller instead), and (2) the exact Foundation Models API surface
// against the iOS 26 SDK (SystemLanguageModel availability cases and
// the respond(generating:) call), which was written from Apple's
// published documentation, not from a local build.

@objc(OnDeviceAIPlugin)
public class OnDeviceAIPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "OnDeviceAIPlugin"
    public let jsName = "OnDeviceAI"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getAvailability", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "downloadModel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "generate", returnType: CAPPluginReturnPromise),
    ]

    private func status() -> String {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            switch SystemLanguageModel.default.availability {
            case .available:
                return "available"
            case .unavailable(let reason):
                switch reason {
                case .modelNotReady:
                    // The OS fetches the model itself once Apple
                    // Intelligence is on; there is no force download
                    // API, so this maps to the web layer's
                    // downloadable state (never downloaded silently).
                    return "downloadable"
                case .deviceNotEligible, .appleIntelligenceNotEnabled:
                    return "unavailable"
                @unknown default:
                    return "unavailable"
                }
            }
        }
        #endif
        return "unavailable"
    }

    @objc func getAvailability(_ call: CAPPluginCall) {
        call.resolve(["status": status()])
    }

    @objc func downloadModel(_ call: CAPPluginCall) {
        // No programmatic download exists in Foundation Models; the
        // model arrives with Apple Intelligence enablement. The honest
        // answer is the current status, rechecked.
        call.resolve(["status": status()])
    }

    @objc func generate(_ call: CAPPluginCall) {
        guard let prompt = call.getString("prompt"), !prompt.isEmpty else {
            call.reject("generate requires a prompt")
            return
        }
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            Task {
                do {
                    let text = try await Self.runModel(prompt: prompt)
                    call.resolve(["text": text])
                } catch {
                    call.reject("On device model failed: \(error.localizedDescription)")
                }
            }
            return
        }
        #endif
        call.reject("On device model is unavailable on this device")
    }

    #if canImport(FoundationModels)
    @available(iOS 26.0, *)
    private static func runModel(prompt: String) async throws -> String {
        // One fresh session per call: the web layer already chunks
        // booking text to fit the short per session context (about
        // 4,096 tokens), and a stateless session keeps one paste from
        // leaking into the next.
        let session = LanguageModelSession(
            instructions: "You extract structured travel data from pasted text for an itinerary app. Copy values exactly as printed. Never infer, estimate, or fill a value from outside knowledge. Omit anything the text does not print."
        )
        if prompt.contains("<message>") {
            let response = try await session.respond(to: prompt, generating: GeneratedChanges.self)
            return serializeChanges(response.content)
        }
        let response = try await session.respond(to: prompt, generating: GeneratedBookings.self)
        return serializeBookings(response.content)
    }

    @available(iOS 26.0, *)
    private static func serializeBookings(_ generated: GeneratedBookings) -> String {
        var bookings: [[String: Any]] = []
        for f in generated.flights {
            bookings.append([
                "kind": "flight",
                "carrier": f.carrier,
                "carrierName": f.carrierName,
                "flightNumber": f.flightNumber,
                "fromCode": f.fromCode,
                "toCode": f.toCode,
                "fromCity": f.fromCity,
                "toCity": f.toCity,
                "dateIso": f.dateIso,
                "departMin": f.departMin,
                "arriveMin": f.arriveMin,
                "arriveDateIso": f.arriveDateIso,
                "terminal": f.terminal,
                "reference": f.reference,
                // The cloud schema's rule, kept: UTC instants are
                // derived by code from grounded fields, never by the
                // model, so both are null here and grounding derives
                // them (or rejects the candidate).
                "departureUtc": NSNull(),
                "arrivalUtc": NSNull(),
            ])
        }
        for s in generated.stays {
            bookings.append([
                "kind": "hotel",
                "propertyName": s.propertyName,
                "provider": s.provider,
                "checkInDate": s.checkInDate,
                "checkOutDate": s.checkOutDate,
                "nights": s.nights,
                "reference": s.reference,
                "roomType": s.roomType,
            ])
        }
        return serializeJSON(["bookings": bookings])
    }

    @available(iOS 26.0, *)
    private static func serializeChanges(_ generated: GeneratedChanges) -> String {
        let changes: [[String: Any]] = generated.changes.map { c in
            [
                "flightNumber": c.flightNumber,
                "dateIso": c.dateIso,
                "newDepartMin": c.newDepartMin ?? NSNull(),
                "newArriveMin": c.newArriveMin ?? NSNull(),
                "newGate": c.newGate,
                "cancelled": c.cancelled,
            ] as [String: Any]
        }
        return serializeJSON(["changes": changes])
    }

    private static func serializeJSON(_ object: [String: Any]) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: object),
              let text = String(data: data, encoding: .utf8) else {
            return "{\"bookings\": [], \"changes\": []}"
        }
        return text
    }
    #endif
}

#if canImport(FoundationModels)
@available(iOS 26.0, *)
@Generable
struct GeneratedFlight {
    @Guide(description: "Two character airline code as printed in the flight number")
    var carrier: String
    @Guide(description: "Airline name as printed, empty string if none")
    var carrierName: String
    @Guide(description: "Carrier code plus digits, no space, as printed")
    var flightNumber: String
    @Guide(description: "Three letter departure airport code as printed")
    var fromCode: String
    @Guide(description: "Three letter arrival airport code as printed")
    var toCode: String
    @Guide(description: "Departure city or airport name as printed next to the code")
    var fromCity: String
    @Guide(description: "Arrival city or airport name as printed next to the code")
    var toCity: String
    @Guide(description: "Departure date, YYYY-MM-DD")
    var dateIso: String
    @Guide(description: "Local departure time as minutes after midnight, 0 to 1439")
    var departMin: Int
    @Guide(description: "Local arrival time as minutes after midnight, 0 to 1439")
    var arriveMin: Int
    @Guide(description: "Arrival date, YYYY-MM-DD; the same as dateIso if not printed")
    var arriveDateIso: String
    @Guide(description: "Departure terminal as printed, empty string if none")
    var terminal: String
    @Guide(description: "Booking reference as printed, empty string if none")
    var reference: String
}

@available(iOS 26.0, *)
@Generable
struct GeneratedStay {
    @Guide(description: "Property name as printed")
    var propertyName: String
    @Guide(description: "One of: Hotel, Booking.com, Expedia, Hostelworld, Airbnb")
    var provider: String
    @Guide(description: "Check in date, YYYY-MM-DD")
    var checkInDate: String
    @Guide(description: "Check out date, YYYY-MM-DD")
    var checkOutDate: String
    @Guide(description: "Integer nights between the dates")
    var nights: Int
    @Guide(description: "Booking reference as printed, empty string if none")
    var reference: String
    @Guide(description: "Room type as printed, empty string if none")
    var roomType: String
}

@available(iOS 26.0, *)
@Generable
struct GeneratedBookings {
    @Guide(description: "Every flight booking fully printed in the text; omit any booking whose required values are not printed")
    var flights: [GeneratedFlight]
    @Guide(description: "Every accommodation stay fully printed in the text; omit any stay whose required values are not printed")
    var stays: [GeneratedStay]
}

@available(iOS 26.0, *)
@Generable
struct GeneratedChange {
    @Guide(description: "Carrier code plus digits, no space, as printed")
    var flightNumber: String
    @Guide(description: "The flight date, YYYY-MM-DD as printed, empty string if the message prints no date")
    var dateIso: String
    @Guide(description: "The new local departure time as minutes after midnight, or null when no new time is printed")
    var newDepartMin: Int?
    @Guide(description: "The new local arrival time as minutes after midnight, or null when no new time is printed")
    var newArriveMin: Int?
    @Guide(description: "The new gate as printed, empty string if none")
    var newGate: String
    @Guide(description: "True only when the message states the flight is cancelled")
    var cancelled: Bool
}

@available(iOS 26.0, *)
@Generable
struct GeneratedChanges {
    @Guide(description: "The one flight disruption the message reports; empty when the message is not about a flight disruption")
    var changes: [GeneratedChange]
}
#endif
