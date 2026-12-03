// Tonight near you: the live source seam.
//
// Tonight candidates come only from live external sources: venue and
// event listings, festival calendars, a lodging's own published event
// board. This file is the seam those sources plug into, and nothing
// else. NO provider is bundled: the app makes no network calls for this
// feature yet, so the shared registry below starts empty and the card
// (ui/tonight-card.ts) simply does not appear.
//
// The seam: when a live source is configured, the shell registers a
// provider here:
//
//   tonightRegistry.register(new SomeListingsProvider(...));
//
// Registration is the only way a candidate can exist. There is no
// bundled, cached, or generated fallback list, by design: where no
// live source covers the place, there is nothing to show.

import type { TonightCandidate, TonightSourcedCandidate } from '../core/tonight';

export type { TonightCandidate, TonightSourcedCandidate };

export interface TonightProvider {
  /** Display name of the source, shown on the card as attribution. */
  readonly name: string;
  /**
   * Candidates happening at `place` on the local date `dateISO`
   * (yyyy-mm-dd). Times on the returned candidates are ISO datetimes in
   * the place's local time, as the source publishes them. Return an
   * empty array when the source covers nothing there that night; throw
   * only on failure, which collectTonight treats as "no candidates".
   */
  fetchTonight(place: string, dateISO: string): Promise<TonightCandidate[]>;
}

/**
 * Only web URLs may stand as a candidate's listing link. A provider is
 * external data: an href with a javascript: or data: scheme would run
 * in page context when the traveler taps it, and a relative or
 * malformed value cannot be the attribution the honesty rules require.
 * Anything that does not parse as an absolute http or https URL is
 * unusable. The card re checks with this same test at the sink.
 */
export function isWebUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function isUsableCandidate(value: unknown): value is TonightCandidate {
  if (typeof value !== 'object' || value === null) return false;
  const c = value as Partial<TonightCandidate>;
  // A candidate without a title, a start, or a source URL cannot be
  // shown: the URL is the attribution the honesty rules require.
  return (
    typeof c.title === 'string' &&
    c.title.trim() !== '' &&
    typeof c.startsAtISO === 'string' &&
    /^\d{4}-\d{2}-\d{2}/.test(c.startsAtISO) &&
    typeof c.sourceUrl === 'string' &&
    isWebUrl(c.sourceUrl)
  );
}

/**
 * The set of live sources the shell has configured. Order is
 * registration order; collecting asks every provider and keeps each
 * candidate attached to the name of the provider that returned it.
 */
export class TonightRegistry {
  private readonly providers: TonightProvider[] = [];
  // Keep it simple pause (ideal form round 2, item 6): while paused,
  // collecting asks no provider at all. Registration is unaffected;
  // the sources are simply not checked until the pause lifts.
  private paused = false;

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  isPaused(): boolean {
    return this.paused;
  }

  register(provider: TonightProvider): void {
    if (!provider || typeof provider.name !== 'string' || provider.name.trim() === '') {
      throw new RangeError('a tonight provider needs a non empty name');
    }
    if (typeof provider.fetchTonight !== 'function') {
      throw new RangeError('a tonight provider needs fetchTonight');
    }
    if (this.providers.some((p) => p.name === provider.name)) {
      throw new RangeError('a tonight provider named "' + provider.name + '" is already registered');
    }
    this.providers.push(provider);
  }

  hasProviders(): boolean {
    return this.providers.length > 0;
  }

  providerNames(): string[] {
    return this.providers.map((p) => p.name);
  }

  /**
   * Ask every registered provider for tonight at `place` and return the
   * candidates with their source name attached. A provider that throws
   * or returns unusable entries contributes nothing: a broken source is
   * silence, never a fabricated listing.
   */
  async collectTonight(place: string, dateISO: string): Promise<TonightSourcedCandidate[]> {
    if (this.paused) return [];
    const collected: TonightSourcedCandidate[] = [];
    for (const provider of this.providers) {
      // The pause can land while a collection is in flight (the shell
      // applies it on render): stop asking further providers the
      // moment it flips, instead of only honoring a pause that was
      // already set when the collection started.
      if (this.paused) break;
      let returned: TonightCandidate[];
      try {
        returned = await provider.fetchTonight(place, dateISO);
      } catch {
        continue;
      }
      if (!Array.isArray(returned)) continue;
      for (const candidate of returned) {
        if (!isUsableCandidate(candidate)) continue;
        collected.push({ ...candidate, sourceName: provider.name });
      }
    }
    return collected;
  }
}

/**
 * The shared registry the shell registers live sources into. It starts
 * EMPTY: no provider is bundled with the app, so until the shell
 * registers one, tonight has no candidates anywhere and the card never
 * appears.
 */
export const tonightRegistry = new TonightRegistry();
