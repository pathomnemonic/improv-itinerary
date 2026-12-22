// Builds the living strip for the glance page from today's records: timed
// stops, and the sun's arc when any stop of the day has coordinates. The sun is
// read in the day's own zone, so a phone still on home time draws the place's day.
import type { Item } from '../core/types';
import { dayStripFor } from '../core/day-strip';
import { sunTimes } from '../core/sun-arc';
import { utcToLocalInZone } from '../core/tz';
import { dayStripHtml } from './glance-card';

export function glanceStripFor(src: { dateISO: string; items: Item[]; zone: string | null }, nowMin: number): string {
  const timed = src.items.filter((i) => i.startMin !== null && i.startMin !== undefined && i.status !== 'dropped');
  const stops = timed.map((i) => ({ startMin: i.startMin as number, title: i.title }));
  let sun: { riseMin: number; setMin: number } | null = null;
  const placed = src.items.filter((i) => i.coords);
  if (placed.length > 0 && src.zone) {
    const lat = placed.reduce((a, i) => a + (i.coords as { lat: number }).lat, 0) / placed.length;
    const lng = placed.reduce((a, i) => a + (i.coords as { lng: number }).lng, 0) / placed.length;
    const t = sunTimes(lat, lng, src.dateISO);
    const r = t ? utcToLocalInZone(src.zone, t.riseMs) : null;
    const s = t ? utcToLocalInZone(src.zone, t.setMs) : null;
    if (r && s) {
      // A sunset after local midnight reads as a small minute count,
      // but its own date says it belongs to the next day: count it
      // past 1440 and let the strip clamp the drawn window to the
      // day, instead of dropping the arc.
      const setMin = s.dateIso > r.dateIso ? s.minutes + 1440 : s.minutes;
      if (setMin > r.minutes) sun = { riseMin: r.minutes, setMin };
    }
  }
  const strip = dayStripFor({ stops, nowMin, sun });
  return strip ? '<div class="gstrip">' + dayStripHtml(strip) + '</div>' : '';
}
