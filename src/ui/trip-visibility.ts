// Trip visibility on user facing surfaces (UI phase 3).
//
// QA and proof fixture trips are engineering scaffolding: capture
// harnesses and test seeds create trips whose titles carry words
// like "proof" or "fixture" ("Empty proof trip", "No days proof
// trip"). They are data in the same store a traveler uses, so
// without a gate they list on the Home screen beside real trips.
// The gate is by the trip's own markings only: a title phrase or an
// id prefix that names it as a fixture. A traveler's own trips,
// including the sample trip they load on purpose, never match.

import type { Trip } from '../core/types';

// Title patterns that identify engineering scaffold trips.
// Each pattern targets the specific naming conventions used by QA
// harnesses and test seeds, NOT ordinary English usage of the same
// words.  "proof trip" as a phrase catches "Empty proof trip" etc.
// but not "Weather-proof weekend" or "Proof of concept vacation".
// "qa" followed by a test/scaffold noun catches "QA sandbox" but
// not "QA conference trip".  "fixture" is gated only in scaffold
// positions: leading the title ("Fixture reset run"), paired with
// a scaffold noun ("fixture seed", "test fixture"). The standalone
// word used to match anywhere, which silently hid a traveler's own
// trips with ordinary titles like "Light fixture tour" or "Kitchen
// fixture shopping trip" from the Home list (pass 3 slice 14
// finding 14). The bundled demo and sample trips are NOT gated
// here: they carry Trip.fixture, but that marker names authored
// demo content the traveler loads on purpose and must keep seeing
// (sampleTripDisplay below labels it), so it is deliberately not
// an arm of this gate.
const QA_TITLE_PHRASES = [
  /\bproof trip\b/i,
  /^\s*fixture\b/i,
  /\bfixture\s+(trip|seed|data|test|run|reset|harness|sandbox|stub|mock)\b/i,
  /\btest\s+fixture\b/i,
  /\bqa\s+(sandbox|seed|harness|stub|mock|fixture|test)\b/i,
];

const QA_ID_PREFIX = /^(proof|fixture|qa)[-_]/i;

export function isQaFixtureTrip(trip: Trip): boolean {
  return (
    QA_TITLE_PHRASES.some((re) => re.test(trip.title)) ||
    QA_ID_PREFIX.test(trip.id)
  );
}

/** The trips a user facing list may show, in their stored order. */
export function visibleTripsForHome(trips: readonly Trip[]): Trip[] {
  return trips.filter((t) => !isQaFixtureTrip(t));
}

/** The short name for tight chrome (the Today back link): the first
 *  destination plus the word trip, falling back to the cleaned
 *  title when the trip names no destination. */
export function tripShortName(trip: Trip): string {
  const first = (trip.destinations ?? []).find((d) => d.trim() !== '');
  if (first) return first.trim() + ' trip';
  return sampleTripDisplay(trip).title;
}

export function sampleTripDisplay(trip: Trip): { title: string; sample: boolean } {
  const hasMarker = /\(sample\)\s*$/i.test(trip.title);
  const sample = trip.id.startsWith('trip-sample-') || hasMarker;
  const title = trip.title.replace(/\s*\(sample\)\s*$/i, '').trim();
  return { title, sample };
}
