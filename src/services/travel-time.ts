// Travel time providers for the leave by calculator.
// No network calls and no API keys. A provider answers "how many minutes from
// place A to place B" or returns null when it does not know. Callers must treat
// null as unknown and never substitute a guess.

import type { BufferProfile } from '../core/leaveby';

export interface TravelTimeProvider {
  readonly id: string;
  // Minutes from one free text place query to another, or null when unknown.
  minutesBetween(fromQuery: string, toQuery: string): Promise<number | null>;
  readonly bufferProfile?: Partial<BufferProfile>;
}

export type ManualLegRecord = Record<string, number>;

export function isValidMinutes(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function normalizePlaceQuery(query: string): string {
  return query.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function legKey(fromQuery: string, toQuery: string): string {
  return JSON.stringify([normalizePlaceQuery(fromQuery), normalizePlaceQuery(toQuery)]);
}

// Traveler supplied minutes, stored in a plain record. No network calls and no
// API keys. The record itself is the persisted data, so a stored JSON object can
// be passed straight into the constructor.

export class ManualTravelTimeProvider implements TravelTimeProvider {
  readonly id = 'manual';
  readonly bufferProfile?: Partial<BufferProfile>;
  private readonly legs: ManualLegRecord = {};

  constructor(legs: ManualLegRecord = {}, bufferProfile?: Partial<BufferProfile>) {
    for (const key of Object.keys(legs)) {
      const value = legs[key];
      if (isValidMinutes(value)) this.legs[key] = value;
    }
    if (bufferProfile) this.bufferProfile = { ...bufferProfile };
  }

  setLeg(fromQuery: string, toQuery: string, minutes: number): void {
    if (!normalizePlaceQuery(fromQuery) || !normalizePlaceQuery(toQuery)) {
      throw new RangeError('setLeg needs two non empty place queries');
    }
    if (!isValidMinutes(minutes)) {
      throw new RangeError('travel minutes must be a finite number >= 0');
    }
    this.legs[legKey(fromQuery, toQuery)] = minutes;
  }

  clearLeg(fromQuery: string, toQuery: string): boolean {
    return delete this.legs[legKey(fromQuery, toQuery)];
  }

  getLeg(fromQuery: string, toQuery: string): number | null {
    if (!normalizePlaceQuery(fromQuery) || !normalizePlaceQuery(toQuery)) return null;
    const key = legKey(fromQuery, toQuery);
    if (!(key in this.legs)) return null;
    const value = this.legs[key];
    return isValidMinutes(value) ? value : null;
  }

  async minutesBetween(fromQuery: string, toQuery: string): Promise<number | null> {
    return this.getLeg(fromQuery, toQuery);
  }

  toRecord(): ManualLegRecord {
    return { ...this.legs };
  }
}

// Always unknown. Use it when no travel source is configured so the today view
// shows "travel time unknown" instead of an invented leave by time.

export class UnavailableTravelTimeProvider implements TravelTimeProvider {
  readonly id = 'unavailable';

  async minutesBetween(_fromQuery: string, _toQuery: string): Promise<number | null> {
    return null;
  }
}

// Safe wrapper: missing queries, provider errors, and invalid values all
// become null rather than a fabricated number.

export async function resolveTravelMin(
  provider: TravelTimeProvider,
  fromQuery: string | null,
  toQuery: string | null,
): Promise<number | null> {
  if (!fromQuery || !toQuery) return null;
  if (!normalizePlaceQuery(fromQuery) || !normalizePlaceQuery(toQuery)) return null;
  try {
    const minutes = await provider.minutesBetween(fromQuery, toQuery);
    return isValidMinutes(minutes) ? minutes : null;
  } catch {
    return null;
  }
}

/**
 * A resolved travel figure with its source labels (round 2, item 10d).
 * fetchedAtMs is always null from this seam: no provider exposes a
 * fetch time (the OSRM provider caches per pair for its instance's
 * life with no timestamp, and manual legs carry no timestamp), so a
 * caller must not present the figure as live or freshly fetched. The
 * provider id is the only provenance the seam can honestly supply.
 */
export interface TravelTimeResolution {
  minutes: number | null;
  providerId: string;
  fetchedAtMs: null;
}

export async function resolveTravelTime(
  provider: TravelTimeProvider,
  fromQuery: string | null,
  toQuery: string | null,
): Promise<TravelTimeResolution> {
  const minutes = await resolveTravelMin(provider, fromQuery, toQuery);
  return { minutes, providerId: provider.id, fetchedAtMs: null };
}
