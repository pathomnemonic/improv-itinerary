// GPX track export and import: the one deliberate path that lets
// recorded tracks leave or enter the device, through a file the
// traveler explicitly asks for or picks. Pure module; no DOM, no
// network, no dependency.

import type { TrackPoint, DayTrackRecord } from './day-track';
import { trackRecordId } from './day-track';

// ---------------------------------------------------------------------------
// XML escape helper (structural: dates, numbers, ISO times cannot
// carry these, but the builder escapes the date text in <name>
// so the rule is structural, not hopeful).
// ---------------------------------------------------------------------------

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// ---------------------------------------------------------------------------
// 3. GPX EXPORT
// ---------------------------------------------------------------------------

/** Build a GPX 1.1 document from an array of day tracks.
 *  Input: one entry per day in date order. Days with zero points
 *  are omitted entirely. The output is a complete GPX 1.1 string. */
export function buildGpx(
  days: readonly { date: string; points: readonly TrackPoint[] }[],
): string {
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml +=
    '<gpx version="1.1" creator="Improv Itinerary" xmlns="http://www.topografix.com/GPX/1/1">\n';

  for (const day of days) {
    if (day.points.length === 0) continue;
    xml += '<trk>\n';
    xml += '<name>' + escapeXml(day.date) + '</name>\n';
    xml += '<trkseg>\n';
    // Points in timestamp order
    const sorted = [...day.points].sort((a, b) => a.t - b.t);
    for (const pt of sorted) {
      xml +=
        '<trkpt lat="' +
        pt.lat.toFixed(6) +
        '" lon="' +
        pt.lng.toFixed(6) +
        '">' +
        '<time>' +
        new Date(pt.t).toISOString() +
        '</time>' +
        '</trkpt>\n';
    }
    xml += '</trkseg>\n';
    xml += '</trk>\n';
  }

  xml += '</gpx>';
  return xml;
}

// ---------------------------------------------------------------------------
// 4. GPX IMPORT
// ---------------------------------------------------------------------------

/** Un-XML a text value: strip tags and decode entities.
 *  Matches the style of src/parse/places-file.ts. */
function unxml(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}

const MAX_INPUT_LENGTH = 10_000_000;
const MAX_USABLE_POINTS = 20_000;

export interface ParsedGpxTrack {
  segments: TrackPoint[][];
  skipped: number;
}

/** Parse a GPX track file into segments of TrackPoints.
 *  Returns null when the text is not a GPX document, is too large,
 *  or yields zero usable points. Never throws. */
export function parseGpxTrack(text: string): ParsedGpxTrack | null {
  try {
    if (text.length > MAX_INPUT_LENGTH) return null;
    if (!/<gpx[\s>]/i.test(text)) return null;

    let skipped = 0;
    let totalUsable = 0;
    const segments: TrackPoint[][] = [];

    // Match <trk> blocks in document order
    const trkRegex = /<trk[\s>][\s\S]*?<\/trk>/gi;
    let trkMatch: RegExpExecArray | null;

    while ((trkMatch = trkRegex.exec(text)) !== null) {
      const trkBlock = trkMatch[0];
      const segmentPoints: TrackPoint[] = [];

      // Match <trkseg> blocks inside this <trk>
      const segRegex = /<trkseg[\s>][\s\S]*?<\/trkseg>/gi;
      let segMatch: RegExpExecArray | null;

      while ((segMatch = segRegex.exec(trkBlock)) !== null) {
        const segBlock = segMatch[0];

        // Match <trkpt> elements
        const ptRegex = /<trkpt\s([^>]*)>([\s\S]*?)<\/trkpt>/gi;
        let ptMatch: RegExpExecArray | null;

        while ((ptMatch = ptRegex.exec(segBlock)) !== null) {
          const attrs = ptMatch[1];
          const body = ptMatch[2];

          // Parse lat and lon from attributes
          const latStr = /lat="([^"]+)"/i.exec(attrs)?.[1];
          const lonStr = /lon="([^"]+)"/i.exec(attrs)?.[1];
          if (!latStr || !lonStr) {
            skipped++;
            continue;
          }

          const lat = Number(latStr);
          const lng = Number(lonStr);

          if (
            !Number.isFinite(lat) ||
            !Number.isFinite(lng) ||
            Math.abs(lat) > 90 ||
            Math.abs(lng) > 180 ||
            (lat === 0 && lng === 0)
          ) {
            skipped++;
            continue;
          }

          // Parse <time> child
          const timeMatch = /<time>([\s\S]*?)<\/time>/i.exec(body);
          if (!timeMatch) {
            skipped++;
            continue;
          }

          const timeText = unxml(timeMatch[1]);
          const parsed = Date.parse(timeText);
          if (!Number.isFinite(parsed)) {
            skipped++;
            continue;
          }

          // Cap check
          if (totalUsable >= MAX_USABLE_POINTS) {
            skipped++;
            continue;
          }

          totalUsable++;
          segmentPoints.push({ lat, lng, t: parsed });
        }
      }

      if (segmentPoints.length > 0) {
        // Sort by t inside the segment
        segmentPoints.sort((a, b) => a.t - b.t);

        // Collapse duplicate timestamps: keep the first, count the rest
        const deduped: TrackPoint[] = [segmentPoints[0]];
        for (let i = 1; i < segmentPoints.length; i++) {
          if (segmentPoints[i].t === deduped[deduped.length - 1].t) {
            skipped++;
          } else {
            deduped.push(segmentPoints[i]);
          }
        }

        segments.push(deduped);
      }
    }

    const totalPoints = segments.reduce((sum, seg) => sum + seg.length, 0);
    if (totalPoints === 0) return null;

    return { segments, skipped };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// 4(b). Import merge
// ---------------------------------------------------------------------------

/** Merge imported points into one day's track record.
 *  The recorded point wins when timestamps collide. The drift
 *  pipeline is NOT run: a GPX file is already a finished recording,
 *  and the export-import round trip must return the same points. */
export function mergeImportedTrack(
  existing: DayTrackRecord | null,
  dayId: string,
  tripId: string,
  incoming: readonly TrackPoint[],
): DayTrackRecord {
  const existingPoints: TrackPoint[] = existing?.points ?? [];
  const existingTimestamps = new Set(existingPoints.map((p) => p.t));

  // Drop incoming points whose timestamp collides with existing
  const added: TrackPoint[] = [];
  for (const pt of incoming) {
    if (!existingTimestamps.has(pt.t)) {
      added.push(pt);
    }
  }

  const merged = [...existingPoints, ...added].sort((a, b) => a.t - b.t);

  const startedAt =
    existing?.startedAt ??
    (merged.length > 0 ? new Date(merged[0].t).toISOString() : new Date().toISOString());
  const endedAt =
    merged.length > 0 ? new Date(merged[merged.length - 1].t).toISOString() : null;

  return {
    id: trackRecordId(dayId),
    tripId,
    dayId,
    points: merged,
    startedAt,
    endedAt,
  };
}
