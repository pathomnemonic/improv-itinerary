// GlanceWidget: the iOS home screen widget (product layer, item 1).
//
// Shows today's plan at a glance: trip name, day count, and what
// is happening or next. It reads the glance payload the app
// publishes (src/core/glance.ts, version 1) from the App Group
// container shared with the app: glance.json in
// group.com.improvitinerary.app.
//
// The app side of the bridge is src/services/widget-bridge.ts,
// and the copy into this container is written by the App target's
// WidgetBridge plugin (ios/App/App/WidgetBridgePlugin.swift),
// which also asks WidgetCenter to reload timelines on every
// publish and clear. Until the App Group entitlement lands on
// the app target (see README.md in this folder), the file is
// absent and the widget shows its placeholder face rather than
// stale data.
//
// Freshness, honestly: widgets are not live, and this one does
// not pretend otherwise. Three mechanisms keep the face honest
// between app opens. The provider only accepts a payload whose
// glance dateISO is this device's today, so a payload from an
// earlier day can never pose as today's plan. The timeline
// carries an entry at the next block's start, where that block
// becomes the running one, and an entry at midnight carrying no
// glance at all, so a new day never opens on yesterday's face.
// And a 30 minute reload policy re-reads the file as a backstop.
// The times in the payload are trip local and the instants here
// are device local; the app publishes in trip terms, so the two
// agree whenever the device has reached the trip, and the date
// gate is the safety net for when they do not.

import WidgetKit
import SwiftUI

struct GlancePayload: Decodable {
    struct Block: Decodable {
        let title: String
        let startMin: Int
        let endMin: Int?
        let timeLabel: String
    }
    struct Glance: Decodable {
        let tripTitle: String
        let dayLabel: String
        let dateISO: String
        let state: String
        let currentBlock: Block?
        let nextBlock: Block?
        let statusLine: String
    }
    let version: Int
    let generatedAtISO: String
    let glance: Glance?
}

struct GlanceEntry: TimelineEntry {
    let date: Date
    let glance: GlancePayload.Glance?
    /// The third line of the face, computed for this entry's own
    /// instant by the provider (an entry built for a future block
    /// start must not reuse the line computed for now).
    let line: String
}

/// The face's third line for a glance read at a given minute of
/// the day, re-derived against that minute rather than trusting
/// the publish time's answer: a block the payload called next may
/// have started (it is the running block now) or ended since.
func glanceLine(_ glance: GlancePayload.Glance, nowMin: Int) -> String {
    var current = glance.currentBlock
    var next = glance.nextBlock
    if let c = current, let end = c.endMin, end <= nowMin {
        current = nil
    }
    if let n = next, n.startMin <= nowMin {
        if let end = n.endMin {
            if end > nowMin { current = n }
        } else {
            current = n
        }
        next = nil
    }
    switch (current, next) {
    case let (c?, n?):
        return "Now: \(c.title) · Next: \(n.title) at \(n.timeLabel)"
    case let (c?, nil):
        return "Now: \(c.title)"
    case let (nil, n?):
        return "Next: \(n.title) at \(n.timeLabel)"
    case (nil, nil):
        return glance.statusLine.isEmpty ? "Nothing timed left today" : glance.statusLine
    }
}

struct GlanceProvider: TimelineProvider {
    private static let appGroup = "group.com.improvitinerary.app"
    private static let fileName = "glance.json"

    private func todayISO() -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: Date())
    }

    private func minutesOfDay(_ date: Date) -> Int {
        let parts = Calendar.current.dateComponents([.hour, .minute], from: date)
        return (parts.hour ?? 0) * 60 + (parts.minute ?? 0)
    }

    /// The payload's glance, accepted only when it describes this
    /// device's today (the date gate in the header).
    private func loadGlance() -> GlancePayload.Glance? {
        guard let container = FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: Self.appGroup)
        else { return nil }
        let url = container.appendingPathComponent(Self.fileName)
        guard let data = try? Data(contentsOf: url),
              let payload = try? JSONDecoder().decode(GlancePayload.self, from: data),
              payload.version == 1,
              let glance = payload.glance,
              glance.dateISO == todayISO()
        else { return nil }
        return glance
    }

    private func entry(at date: Date, glance: GlancePayload.Glance?) -> GlanceEntry {
        guard let glance else {
            return GlanceEntry(date: date, glance: nil, line: "")
        }
        return GlanceEntry(date: date, glance: glance, line: glanceLine(glance, nowMin: minutesOfDay(date)))
    }

    func placeholder(in context: Context) -> GlanceEntry {
        GlanceEntry(date: Date(), glance: nil, line: "")
    }

    func getSnapshot(in context: Context, completion: @escaping (GlanceEntry) -> Void) {
        completion(entry(at: Date(), glance: loadGlance()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<GlanceEntry>) -> Void) {
        let now = Date()
        let glance = loadGlance()
        var entries = [entry(at: now, glance: glance)]
        let calendar = Calendar.current
        let startOfDay = calendar.startOfDay(for: now)
        if let glance, let next = glance.nextBlock {
            // The moment the next block starts, it becomes the
            // running block: an entry there promotes it, so the
            // face never calls a started block "Next". Only
            // within this same day; past midnight the date gate
            // owns the face.
            if let start = calendar.date(byAdding: .minute, value: next.startMin, to: startOfDay),
               start > now,
               let midnight = calendar.date(byAdding: .day, value: 1, to: startOfDay),
               start < midnight {
                let promoted = GlancePayload.Glance(
                    tripTitle: glance.tripTitle,
                    dayLabel: glance.dayLabel,
                    dateISO: glance.dateISO,
                    state: glance.state,
                    currentBlock: next,
                    nextBlock: nil,
                    statusLine: glance.statusLine
                )
                entries.append(entry(at: start, glance: promoted))
            }
        }
        // Midnight: a new day opens on the placeholder unless the
        // app has published that day's glance by then.
        if let midnight = calendar.date(byAdding: .day, value: 1, to: startOfDay) {
            entries.append(GlanceEntry(date: midnight, glance: nil, line: ""))
        }
        // The half hour policy is the backstop re-read; the app
        // also reloads timelines directly on every publish.
        let next = calendar.date(byAdding: .minute, value: 30, to: now)!
        completion(Timeline(entries: entries, policy: .after(next)))
    }
}

struct GlanceWidgetView: View {
    var entry: GlanceEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            if let glance = entry.glance {
                Text(glance.tripTitle)
                    .font(.headline)
                    .lineLimit(1)
                Text(glance.dayLabel)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Text(entry.line)
                    .font(.subheadline)
                    .lineLimit(2)
            } else {
                Text("Improv Itinerary")
                    .font(.headline)
                Text("Open the app to see today")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .padding()
        .widgetURL(URL(string: "com.improvitinerary.app://glance"))
    }
}

@main
struct GlanceWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "GlanceWidget", provider: GlanceProvider()) { entry in
            GlanceWidgetView(entry: entry)
        }
        .configurationDisplayName("Today at a Glance")
        .description("Your trip, the day count, and what is next.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}
