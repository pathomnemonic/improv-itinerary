// Live flight status, behind a provider seam. The app never talks to an
// airline feed directly: a provider (Orion's endpoint, set at build time with
// VITE_FLIGHT_STATUS_URL) answers one question, "what is this flight doing?".
// With no provider configured nothing is asked and nothing is shown; the
// traveler still has the Check flight status link on the ticket.
//
// Only a flight number and a date leave the device, never a name or a
// booking reference.

import type { Item } from '../core/types';

export type FlightState = 'on-time' | 'delayed' | 'cancelled' | 'unknown';

export interface FlightStatus {
  state: FlightState;
  /** Minutes late against the booked departure; 0 when on time. */
  delayMin: number;
  /** Departure gate, when the feed has it. */
  gate?: string;
  /** New departure as an ISO instant, when the feed has it. */
  departureUtc?: string;
}

export interface FlightQuery {
  carrier: string;
  flightNumber: string;
  /** The flight's departure date, YYYY-MM-DD, UTC. */
  date: string;
}

export interface FlightStatusProvider {
  lookup(query: FlightQuery): Promise<FlightStatus | null>;
}

export interface FlightNotice {
  item: Item;
  status: FlightStatus;
  /** One plain line for the Today notice. */
  line: string;
}

const HOUR = 3_600_000;

export function flightQueryFor(item: Item): FlightQuery | null {
  const b = item.booking;
  if (!b || b.subtype !== 'flight' || !b.carrier || !b.flightNumber || !b.departureUtc) return null;
  const t = Date.parse(b.departureUtc);
  if (!Number.isFinite(t)) return null;
  // Drop the carrier prefix whatever it looks like: codes such as B6, U2, 9W
  // and 3K carry a digit, and the number is asked for on its own.
  const compact = b.flightNumber.replace(/\s+/g, '');
  const prefix = b.carrier.replace(/\s+/g, '');
  const bare = compact.toUpperCase().startsWith(prefix.toUpperCase()) ? compact.slice(prefix.length) : compact.replace(/^[A-Za-z]{2}/, '');
  return { carrier: b.carrier, flightNumber: bare || compact, date: new Date(t).toISOString().slice(0, 10) };
}

function lineFor(item: Item, s: FlightStatus): string {
  const carrier = item.booking?.carrier ?? '';
  const num = (item.booking?.flightNumber ?? '').replace(/\s+/g, '');
  const name = num.toUpperCase().startsWith(carrier.toUpperCase()) ? num : carrier + num;
  if (s.state === 'cancelled') return name + ' is cancelled.';
  if (s.state === 'delayed') return name + ' is delayed ' + s.delayMin + ' min' + (s.gate ? ', gate ' + s.gate : '') + '.';
  if (s.gate) return name + ' is on time, gate ' + s.gate + '.';
  return name + ' is on time.';
}

/**
 * Looks up each flight departing within the window (default: from 3 hours ago
 * to 36 hours ahead) and returns only the ones worth telling the traveler
 * about: delayed, cancelled, or with a gate. A failed lookup is skipped.
 */
export async function checkFlights(
  items: readonly Item[],
  provider: FlightStatusProvider | null,
  now: Date,
  opts: { pastH?: number; aheadH?: number } = {},
): Promise<FlightNotice[]> {
  if (!provider) return [];
  const lo = now.getTime() - (opts.pastH ?? 3) * HOUR;
  const hi = now.getTime() + (opts.aheadH ?? 36) * HOUR;
  const out: FlightNotice[] = [];
  for (const item of items) {
    const q = flightQueryFor(item);
    const dep = item.booking?.departureUtc ? Date.parse(item.booking.departureUtc) : NaN;
    if (!q || !(dep >= lo && dep <= hi)) continue;
    let status: FlightStatus | null = null;
    try {
      status = await provider.lookup(q);
    } catch {
      status = null;
    }
    if (!status || status.state === 'unknown') continue;
    if (status.state === 'on-time' && !status.gate) continue;
    out.push({ item, status, line: lineFor(item, status) });
  }
  return out;
}

/** A provider that asks an HTTP endpoint: GET url?carrier=&flight=&date=. */
export function httpFlightStatusProvider(url: string, fetchFn: (u: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>): FlightStatusProvider {
  return {
    async lookup(q) {
      const res = await fetchFn(url + (url.includes('?') ? '&' : '?') + 'carrier=' + encodeURIComponent(q.carrier) + '&flight=' + encodeURIComponent(q.flightNumber) + '&date=' + q.date);
      if (!res.ok) return null;
      const j = (await res.json()) as Record<string, unknown>;
      const state = j.state === 'delayed' || j.state === 'cancelled' || j.state === 'on-time' ? j.state : 'unknown';
      const delay = typeof j.delayMin === 'number' && j.delayMin > 0 ? Math.round(j.delayMin) : 0;
      return {
        state: state === 'on-time' && delay > 0 ? 'delayed' : state,
        delayMin: delay,
        gate: typeof j.gate === 'string' && j.gate ? j.gate : undefined,
        departureUtc: typeof j.departureUtc === 'string' ? j.departureUtc : undefined,
      };
    },
  };
}

export function configuredFlightStatusProvider(): FlightStatusProvider | null {
  const url = (import.meta.env?.VITE_FLIGHT_STATUS_URL as string | undefined)?.trim();
  if (!url || !/^https:\/\//.test(url)) return null;
  return httpFlightStatusProvider(url, (u) => fetch(u));
}
