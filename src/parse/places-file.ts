// Saved places files: a map app's export of the places a traveler starred,
// turned into bench ideas through the normal import review. Four shapes are
// read, all from files the traveler already has and nothing is fetched:
//   - Google Takeout "Saved places" GeoJSON
//   - a Google Maps list CSV (Title, Note, URL, Comment)
//   - KML (Google My Maps, Organic Maps and most others)
//   - GPX waypoints
// The result is the app's own import JSON with an ideas list only, so it
// goes through the same review and the same rules as any other import.

export interface PlaceRow {
  title: string;
  place: string;
  notes: string;
  lat: number | null;
  lng: number | null;
}

export const MAX_PLACES = 200;

function unxml(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function validCoord(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
}

function fromGeoJson(text: string): PlaceRow[] | null {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return null;
  }
  const feats = (doc as { type?: string; features?: unknown[] })?.features;
  if (!Array.isArray(feats) || (doc as { type?: string }).type !== 'FeatureCollection') return null;
  const rows: PlaceRow[] = [];
  for (const f of feats) {
    const o = f as { properties?: Record<string, unknown>; geometry?: { type?: string; coordinates?: unknown } };
    const p = o.properties ?? {};
    const loc = (p.location ?? {}) as Record<string, unknown>;
    const title = String(p.Title ?? p.title ?? p.name ?? loc.name ?? '').trim();
    if (!title) continue;
    const address = String(loc.address ?? p.address ?? '').trim();
    const url = String(p['Google Maps URL'] ?? p.google_maps_url ?? p.url ?? '').trim();
    const comment = String(p.Comment ?? p.comment ?? p.Note ?? p.note ?? '').trim();
    let lat: number | null = null;
    let lng: number | null = null;
    const c = o.geometry?.type === 'Point' && Array.isArray(o.geometry.coordinates) ? o.geometry.coordinates : null;
    if (c && validCoord(Number(c[1]), Number(c[0]))) {
      lat = Number(c[1]);
      lng = Number(c[0]);
    }
    rows.push({ title, place: address, notes: [comment, url].filter(Boolean).join('\n'), lat, lng });
  }
  return rows;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const t = text.replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (quoted) {
      if (ch === '"' && t[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

function fromCsv(text: string): PlaceRow[] | null {
  const rows = parseCsv(text);
  if (rows.length < 2) return null;
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const ti = head.indexOf('title');
  if (ti < 0 || !head.includes('url')) return null;
  const ni = head.indexOf('note');
  const ui = head.indexOf('url');
  const ci = head.indexOf('comment');
  const out: PlaceRow[] = [];
  for (const r of rows.slice(1)) {
    const title = (r[ti] ?? '').trim();
    if (!title) continue;
    const notes = [r[ni] ?? '', r[ci] ?? '', r[ui] ?? ''].map((s) => s.trim()).filter(Boolean).join('\n');
    out.push({ title, place: '', notes, lat: null, lng: null });
  }
  return out;
}

function fromKml(text: string): PlaceRow[] | null {
  if (!/<kml[\s>]/i.test(text)) return null;
  const out: PlaceRow[] = [];
  for (const m of text.matchAll(/<Placemark[\s>][\s\S]*?<\/Placemark>/gi)) {
    const block = m[0];
    const title = unxml(/<name>([\s\S]*?)<\/name>/i.exec(block)?.[1] ?? '');
    if (!title) continue;
    const desc = unxml(/<description>([\s\S]*?)<\/description>/i.exec(block)?.[1] ?? '');
    const co = /<Point>[\s\S]*?<coordinates>\s*([-\d.eE+]+)\s*,\s*([-\d.eE+]+)/i.exec(block);
    const lat = co ? Number(co[2]) : NaN;
    const lng = co ? Number(co[1]) : NaN;
    const ok = validCoord(lat, lng);
    out.push({ title, place: '', notes: desc, lat: ok ? lat : null, lng: ok ? lng : null });
  }
  return out;
}

function fromGpx(text: string): PlaceRow[] | null {
  if (!/<gpx[\s>]/i.test(text)) return null;
  const out: PlaceRow[] = [];
  for (const m of text.matchAll(/<wpt\s([^>]*)>([\s\S]*?)<\/wpt>/gi)) {
    const lat = Number(/lat="([^"]+)"/i.exec(m[1])?.[1]);
    const lng = Number(/lon="([^"]+)"/i.exec(m[1])?.[1]);
    const title = unxml(/<name>([\s\S]*?)<\/name>/i.exec(m[2])?.[1] ?? '');
    if (!title) continue;
    const desc = unxml(/<(?:desc|cmt)>([\s\S]*?)<\/(?:desc|cmt)>/i.exec(m[2])?.[1] ?? '');
    const ok = validCoord(lat, lng);
    out.push({ title, place: '', notes: desc, lat: ok ? lat : null, lng: ok ? lng : null });
  }
  return out;
}

/** The places in a saved places file, or null when the text is not one. */
export function readPlacesFile(text: string): PlaceRow[] | null {
  const t = text.trim();
  if (!t) return null;
  const rows = t.startsWith('{') ? fromGeoJson(t) : t.startsWith('<') ? (fromKml(t) ?? fromGpx(t)) : fromCsv(t);
  if (!rows || rows.length === 0) return null;
  const seen = new Set<string>();
  const unique: PlaceRow[] = [];
  for (const r of rows) {
    const key = r.title.toLowerCase() + '|' + (r.lat ?? '') + '|' + (r.lng ?? '');
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(r);
  }
  return unique.slice(0, MAX_PLACES);
}

/** The import JSON for these places: ideas only, no days. */
export function placesToImportJson(rows: PlaceRow[], todayISO: string, title = 'Saved places'): string {
  return JSON.stringify(
    {
      format: 'improv-itinerary',
      trip: { title, startDate: todayISO, endDate: todayISO },
      ideas: rows.map((r) => ({
        type: 'idea',
        title: r.title,
        place: r.place,
        notes: r.notes,
        ...(r.lat !== null && r.lng !== null ? { lat: r.lat, lng: r.lng } : {}),
      })),
    },
    null,
    2,
  );
}
