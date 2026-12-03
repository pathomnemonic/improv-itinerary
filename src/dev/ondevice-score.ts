// The on device scoring harness: runs the round 2 simulated traveler
// corpus through the real tiered parser on a real device, where the
// phone's own model answers tier 2, and scores what comes back against
// the expected bookings from the round 2 ingestion report
// (files/simulated-traveler-test-round2-2026-11-30.md, per booking
// table). Entry is gated in main.ts behind ?ondevice-score=1 plus
// the VITE_ONDEVICE_SCORE opt in that only the dev:ondevice and
// build:ondevice package scripts set, so production builds exclude
// the harness entirely: it is neither bundled nor reachable in the
// shipped app.
//
// Scope, honestly: the model tier's extraction contract covers flights
// and stays only, so only the 10 flight and stay bookings of the 22
// are scored. The other 12 (helicopter and ferry legs without flight
// numbers, trains, transfers, events) are out of scope for a model
// tier by design, listed in the report as such, never as failures.
//
// Scoring per expected booking: correct (identity and every expected
// field match), wrong (identity matches, a field differs), missed (no
// booking with that identity). Parsed bookings matching no expected
// identity count as unexpected, the precision measure. This harness
// was never run in the spike's build environment (no model exists
// there); it reports the device's model availability first, and on a
// device without a model it will score tier 1 alone, which the tier
// column makes visible. Steps: tools/ondevice-score/run-on-device.md.

import { ONDEVICE_CASES } from './ondevice-cases';
import { TieredParseService } from '../services/parse';
import { createOnDeviceModel } from '../services/ondevice-ai';
import type { ParsedBooking, ParsedFlight, ParsedStay } from '../parse/tier1';

export interface ExpectedFlight {
  caseId: string;
  label: string;
  kind: 'flight';
  flightNumber: string;
  dateIso: string;
  departMin: number;
  arriveMin: number;
}

export interface ExpectedStay {
  caseId: string;
  label: string;
  kind: 'hotel';
  propertyIncludes: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
}

export type ExpectedBooking = ExpectedFlight | ExpectedStay;

// Expected values are the round 2 report's per booking table, local
// times as printed (minutes after midnight), dates as printed.
export const EXPECTED_BOOKINGS: ExpectedBooking[] = [
  { caseId: 'maren-1', label: 'Maren 1: NH402 OSL to FAE', kind: 'flight', flightNumber: 'NH402', dateIso: '2027-05-12', departMin: 14 * 60 + 25, arriveMin: 15 * 60 + 10 },
  { caseId: 'maren-1', label: 'Maren 2: NH881 FAE to CNP', kind: 'flight', flightNumber: 'NH881', dateIso: '2027-05-15', departMin: 7 * 60 + 40, arriveMin: 8 * 60 + 55 },
  { caseId: 'maren-3', label: 'Maren 5: Guesthouse Undir Kletti stay', kind: 'hotel', propertyIncludes: 'Undir Kletti', checkInDate: '2027-05-12', checkOutDate: '2027-05-15', nights: 3 },
  { caseId: 'maren-5', label: 'Maren 8: Illoqarfiup Guesthouse stay', kind: 'hotel', propertyIncludes: 'Illoqarfiup', checkInDate: '2027-05-15', checkOutDate: '2027-05-22', nights: 7 },
  { caseId: 'kenji-1', label: 'Kenji 1: SW108 NRT to ALA', kind: 'flight', flightNumber: 'SW108', dateIso: '2027-09-04', departMin: 23 * 60 + 50, arriveMin: 5 * 60 + 15 },
  { caseId: 'kenji-1', label: 'Kenji 2: SW714 ALA to SCO', kind: 'flight', flightNumber: 'SW714', dateIso: '2027-09-05', departMin: 8 * 60 + 30, arriveMin: 11 * 60 + 45 },
  { caseId: 'kenji-4', label: 'Kenji 6: Besqala Yurt Camp stay', kind: 'hotel', propertyIncludes: 'Besqala', checkInDate: '2027-09-09', checkOutDate: '2027-09-10', nights: 1 },
  { caseId: 'kenji-5', label: 'Kenji 8: Hotel Jipek Joli stay', kind: 'hotel', propertyIncludes: 'Jipek Joli', checkInDate: '2027-09-10', checkOutDate: '2027-09-12', nights: 2 },
  { caseId: 'kenji-6', label: 'Kenji 10: HY014 NCU to TAS', kind: 'flight', flightNumber: 'HY014', dateIso: '2027-09-12', departMin: 11 * 60 + 20, arriveMin: 12 * 60 + 55 },
  { caseId: 'kenji-6', label: 'Kenji 11: HY527 TAS to NRT', kind: 'flight', flightNumber: 'HY527', dateIso: '2027-09-12', departMin: 22 * 60 + 5, arriveMin: 9 * 60 + 40 },
];

export const OUT_OF_SCOPE_COUNT = 12;

const DESTINATIONS: Record<string, string[]> = {
  maren: ['Oslo', 'Faroe Islands', 'Tórshavn', 'Ittoqqortoormiit', 'Greenland'],
  kenji: ['Tokyo', 'Almaty', 'Aktau', 'Mangystau', 'Nukus'],
};

/**
 * Derive the DESTINATIONS key from a case's traveler field.
 * Fails loudly if no known traveler key is found.
 */
export function travelerKey(traveler: string): string {
  const lower = traveler.toLowerCase();
  const keys = Object.keys(DESTINATIONS);
  const match = keys.find((k) => lower.includes(k));
  if (!match) {
    throw new Error(
      `No destination set for traveler: "${traveler}". Known traveler keys: ${keys.join(', ')}.`,
    );
  }
  return match;
}

export interface CaseScore {
  caseId: string;
  tierUsed: number | 'none';
  correct: string[];
  wrong: string[];
  missed: string[];
  unexpected: string[];
}

function flightIdentity(b: ParsedBooking): string | null {
  return b.kind === 'flight' ? (b as ParsedFlight).flightNumber : null;
}

function stayMatches(b: ParsedBooking, e: ExpectedStay): boolean {
  if (b.kind !== 'hotel') return false;
  const s = b as ParsedStay;
  return s.propertyName.toLowerCase().includes(e.propertyIncludes.toLowerCase());
}

export function scoreCase(
  caseId: string,
  tierUsed: number | 'none',
  bookings: readonly ParsedBooking[],
): CaseScore {
  const expected = EXPECTED_BOOKINGS.filter((e) => e.caseId === caseId);
  const score: CaseScore = { caseId, tierUsed, correct: [], wrong: [], missed: [], unexpected: [] };
  const claimed = new Set<number>();
  for (const e of expected) {
    let matchIndex = -1;
    if (e.kind === 'flight') {
      matchIndex = bookings.findIndex((b, i) => !claimed.has(i) && flightIdentity(b) === e.flightNumber);
    } else {
      matchIndex = bookings.findIndex((b, i) => !claimed.has(i) && stayMatches(b, e));
    }
    if (matchIndex < 0) {
      score.missed.push(e.label);
      continue;
    }
    claimed.add(matchIndex);
    const b = bookings[matchIndex] as ParsedFlight | ParsedStay;
    const diffs: string[] = [];
    if (e.kind === 'flight') {
      const f = b as ParsedFlight;
      if (f.dateIso !== e.dateIso) diffs.push(`date ${f.dateIso} != ${e.dateIso}`);
      if (f.departMin !== e.departMin) diffs.push(`departMin ${f.departMin} != ${e.departMin}`);
      if (f.arriveMin !== e.arriveMin) diffs.push(`arriveMin ${f.arriveMin} != ${e.arriveMin}`);
    } else {
      const s = b as ParsedStay;
      if (s.checkInDate !== e.checkInDate) diffs.push(`checkIn ${s.checkInDate} != ${e.checkInDate}`);
      if (s.checkOutDate !== e.checkOutDate) diffs.push(`checkOut ${s.checkOutDate} != ${e.checkOutDate}`);
      if (s.nights !== e.nights) diffs.push(`nights ${s.nights} != ${e.nights}`);
    }
    if (diffs.length === 0) score.correct.push(e.label);
    else score.wrong.push(`${e.label} (${diffs.join('; ')})`);
  }
  bookings.forEach((b, i) => {
    if (claimed.has(i)) return;
    if (b.kind === 'flight') score.unexpected.push(`flight ${(b as ParsedFlight).flightNumber} ${(b as ParsedFlight).dateIso}`);
    else if (b.kind === 'hotel') score.unexpected.push(`stay ${(b as ParsedStay).propertyName} ${(b as ParsedStay).checkInDate}`);
    else score.unexpected.push(`${b.kind} booking`);
  });
  return score;
}

export interface ScoreRun {
  availability: string;
  scores: CaseScore[];
  report: string;
}

export async function runOnDeviceScore(): Promise<ScoreRun> {
  const model = createOnDeviceModel();
  let availability = 'unknown';
  try {
    availability = await model.availability();
  } catch {
    availability = 'error';
  }
  // Tier 3 is disabled so the run measures rules plus the on device
  // tier only, the same isolation the round 2 ingestion used.
  const service = new TieredParseService({ onDevice: model, cloudFunctions: null });
  const scores: CaseScore[] = [];
  for (const c of ONDEVICE_CASES) {
    const key = travelerKey(c.traveler);
    const outcome = await service.parse(c.text, DESTINATIONS[key]);
    scores.push(scoreCase(c.id, outcome.tierUsed, outcome.bookings));
  }

  const totals = scores.reduce(
    (acc, s) => ({
      correct: acc.correct + s.correct.length,
      wrong: acc.wrong + s.wrong.length,
      missed: acc.missed + s.missed.length,
      unexpected: acc.unexpected + s.unexpected.length,
    }),
    { correct: 0, wrong: 0, missed: 0, unexpected: 0 },
  );
  const lines: string[] = [
    'On device parse score: round 2 corpus',
    `Model availability: ${availability}`,
    `In scope: ${EXPECTED_BOOKINGS.length} flight and stay bookings. Out of scope by design: ${OUT_OF_SCOPE_COUNT} (legs, trains, transfers, events).`,
    '',
  ];
  for (const s of scores) {
    lines.push(`${s.caseId} (tier ${s.tierUsed}): correct ${s.correct.length}, wrong ${s.wrong.length}, missed ${s.missed.length}, unexpected ${s.unexpected.length}`);
    for (const l of s.wrong) lines.push(`  wrong: ${l}`);
    for (const l of s.missed) lines.push(`  missed: ${l}`);
    for (const l of s.unexpected) lines.push(`  unexpected: ${l}`);
  }
  lines.push('');
  lines.push(
    `Totals: correct ${totals.correct} of ${EXPECTED_BOOKINGS.length}, wrong ${totals.wrong}, missed ${totals.missed}, unexpected ${totals.unexpected}.`,
  );
  // Derive the tier note from the recorded tierUsed values, not from
  // the availability probe.
  const tiersUsed = new Set(scores.map((s) => s.tierUsed));
  const allTier1 = tiersUsed.size === 1 && tiersUsed.has(1);
  const anyTier2 = tiersUsed.has(2);

  if (availability === 'error') {
    // The availability probe itself failed — report it as a failed
    // probe rather than asserting the model was unavailable.
    if (allTier1) {
      lines.push('Note: the availability probe failed, and every case scored tier 1 alone.');
    } else if (anyTier2) {
      lines.push('Note: the availability probe failed, but tier 2 was used in at least one case.');
    } else {
      lines.push('Note: the availability probe failed; tier column above shows what each case used.');
    }
  } else if (availability !== 'available') {
    // Genuine unavailable status from the probe.
    if (allTier1) {
      lines.push('Note: the model was not available on this device, so these numbers score tier 1 alone.');
    } else {
      lines.push(`Note: the model reported availability '${availability}'; tier column above shows what each case used.`);
    }
  }
  const report = lines.join('\n');
  const w = window as unknown as { __ondeviceScoreResult?: string };
  w.__ondeviceScoreResult = report;
  return { availability, scores, report };
}

/** Render the score run into the page (the harness entry in main.ts). */
export async function renderOnDeviceScore(): Promise<void> {
  document.body.innerHTML = '';
  const pre = document.createElement('pre');
  pre.style.cssText = 'white-space:pre-wrap;font:13px/1.5 monospace;padding:16px;';
  pre.textContent = 'Running the round 2 corpus through the parser on this device...';
  document.body.appendChild(pre);
  try {
    const { report } = await runOnDeviceScore();
    pre.textContent = report;
  } catch (err) {
    pre.textContent = 'Score run failed: ' + (err instanceof Error ? err.message : String(err));
  }
}
