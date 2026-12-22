// C6: location that earns its keep, as pure rules. Given fixes the app already has (while it is
// open, or from the recording the traveler turned on), say when the traveler seems to have arrived
// at a stop, when they have stayed long enough that the stop is probably done, and whether they
// can still make the next leave-by on foot. Everything is a suggestion that waits for a tap: this
// module never marks anything done. Only counts and minutes leave it, never a trail.
import { haversineM, type LatLng } from './day-map';

export interface Fix extends LatLng { atMs: number }

export const ARRIVE_RADIUS_M = 80;
export const DWELL_MIN = 10;
/** A fix that left the radius for this long ends the visit. */
export const LEAVE_GRACE_MIN = 5;
export const WALK_M_PER_MIN = 80;

export interface StopPoint { id: string; title: string; coords: LatLng; endMin: number | null }

export type Presence =
  | { kind: 'none' }
  | { kind: 'arrived'; stopId: string; sinceMs: number }
  | { kind: 'dwelled'; stopId: string; minutes: number };

/** Which stop the traveler is at: the nearest within the radius, with how long they have been there. */
export function presenceFor(fixes: readonly Fix[], stops: readonly StopPoint[]): Presence {
  if (fixes.length === 0) return { kind: 'none' };
  const latest = fixes[fixes.length - 1];
  let best: { stop: StopPoint; d: number } | null = null;
  for (const s of stops) {
    const d = haversineM(latest, s.coords);
    if (d <= ARRIVE_RADIUS_M && (!best || d < best.d)) best = { stop: s, d };
  }
  if (!best) return { kind: 'none' };
  // Walk back while fixes stay inside the radius (allowing short gaps outside).
  let since = latest.atMs;
  let outsideSince: number | null = null;
  for (let i = fixes.length - 1; i >= 0; i--) {
    const f = fixes[i];
    if (haversineM(f, best.stop.coords) <= ARRIVE_RADIUS_M) {
      since = f.atMs;
      outsideSince = null;
    } else {
      outsideSince ??= f.atMs;
      if (latest.atMs - f.atMs > LEAVE_GRACE_MIN * 60000) break;
    }
  }
  const minutes = Math.floor((latest.atMs - since) / 60000);
  return minutes >= DWELL_MIN
    ? { kind: 'dwelled', stopId: best.stop.id, minutes }
    : { kind: 'arrived', stopId: best.stop.id, sinceMs: since };
}

export type LeaveNow =
  | { kind: 'ok'; slackMin: number }
  | { kind: 'late'; byMin: number }
  | { kind: 'unknown' };

/** From where the traveler is, on foot, can they still make the next leave-by minute? */
export function leaveNowFrom(fix: LatLng | null, dest: LatLng | null, nowMin: number, mustArriveByMin: number | null): LeaveNow {
  if (!fix || !dest || mustArriveByMin === null) return { kind: 'unknown' };
  const walkMin = Math.ceil(haversineM(fix, dest) / WALK_M_PER_MIN);
  const slack = mustArriveByMin - (nowMin + walkMin);
  return slack >= 0 ? { kind: 'ok', slackMin: slack } : { kind: 'late', byMin: -slack };
}

/** The one plain line to offer, or null. */
export function presenceLine(p: Presence, stops: readonly StopPoint[]): string | null {
  if (p.kind === 'none') return null;
  const title = stops.find((s) => s.id === p.stopId)?.title ?? 'this stop';
  return p.kind === 'arrived'
    ? 'Looks like you have arrived at ' + title + '.'
    : 'You have been at ' + title + ' for ' + p.minutes + ' minutes. Mark it done?';
}

export function leaveNowLine(l: LeaveNow): string | null {
  if (l.kind === 'unknown') return null;
  return l.kind === 'ok'
    ? 'On foot you would get there with ' + l.slackMin + ' min to spare.'
    : 'On foot you would be about ' + l.byMin + ' min late. Consider a taxi or a later start.';
}
