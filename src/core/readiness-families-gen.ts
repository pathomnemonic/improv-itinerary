// Readiness families generator: extends the entry-form readiness generator
// (src/core/readiness-gen.ts) with five families: Vaccination, eSIM,
// Cash, Insurance, and Packing.
//
// Same contract as the entry-form generator:
//   create: desired checks not yet present.
//   keep:   existing generated checks that stay (done ones are NEVER
//           resurrected).
//   retire: existing OPEN generated checks whose obligation is gone
//           (country left the itinerary). Done checks are history, kept.
//
// Matching key: sourceRef (the readiness rule id) + country + a stable
// anchor date (the entry date for the country). One check per rule per
// country entry, so a re-entry into the same country on a different date
// gets its own set.
//
// Packing derivation decision (stated in plain words):
//   Country/climate-specific packing items from the readiness dataset are
//   generated as Check records through this reconciler, NOT as PackingItem
//   records. This preserves packing's existing template behaviour (a
//   generic list reused across trips, local-only, in its own collection)
//   without interference. The generated packing checks appear in the
//   Readiness drill-down under the "Packing Additions" family, alongside
//   the other families. The traveler's own packing list in the Packing
//   view is untouched.
//
// Pro gating:
//   The generator accepts an `activeProFamilies` set. When ProState.active
//   is false, the caller passes only FREE_FAMILIES. When true, it passes
//   ALL_FAMILIES. The generator skips any rule whose family is not in the
//   set.

import type { Check, Day, Item, Trip } from './types';
import { entryEvents, type EntryEvent } from './readiness-gen';
import { isHomePlace } from './home';
import {
  type ReadinessFamily,
  type ReadinessRule,
  READINESS_RULES,
  readinessRuleStaleness,
  seasonMatches,
} from '../data/readiness-rules';

// ---------------------------------------------------------------------------
// Date helpers (same shape as readiness-gen.ts, kept local to avoid
// coupling to its internals).
// ---------------------------------------------------------------------------
const DAY_MS = 86_400_000;
const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function dateMs(isoDate: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const back = new Date(ms);
  return back.getUTCFullYear() === Number(m[1]) &&
    back.getUTCMonth() === Number(m[2]) - 1 &&
    back.getUTCDate() === Number(m[3])
    ? ms
    : null;
}

function monDY(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return isoDate;
  return MONTHS[Number(m[2]) - 1] + ' ' + Number(m[3]) + ', ' + m[1];
}

function createdAtFrom(todayISO: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(todayISO)) return todayISO + 'T00:00:00.000Z';
  return todayISO;
}

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

// ---------------------------------------------------------------------------
// Generation
// ---------------------------------------------------------------------------

export interface FamilyReadinessPlan {
  create: Check[];
  keep: Check[];
  retire: Check[];
}

function keyOf(sourceRef: string, country: string, entryDate: string): string {
  return sourceRef + '|' + country + '|' + entryDate;
}

function buildFamilyCheck(
  trip: Trip,
  rule: ReadinessRule,
  entry: EntryEvent,
  todayISO: string,
): Check {
  const staleness = readinessRuleStaleness(rule, todayISO);
  let title: string;
  if (staleness === 'expired') {
    title =
      'Confirm ' +
      rule.family +
      ' readiness for ' +
      entry.country;
  } else {
    title = rule.title;
    if (staleness === 'stale') {
      title += '; info last written ' + monDY(rule.checkedAt);
    }
  }
  return {
    id:
      'gen_' +
      rule.id +
      '_' +
      slug(entry.country) +
      '_' +
      entry.entryDate,
    tripId: trip.id,
    dayId: entry.dayId,
    itemId: entry.entryItem ? entry.entryItem.id : null,
    title,
    notes: staleness === 'expired' ? '' : rule.notes,
    deadline: entry.entryDate,
    done: false,
    createdBy: trip.createdBy,
    createdAtISO: createdAtFrom(todayISO),
    generated: true,
    sourceRef: rule.id,
    country: entry.country,
  };
}

/**
 * Generate readiness checks for the five families. Same reconciler
 * contract as generateReadiness in readiness-gen.ts.
 *
 * @param activeFamilies  The families to generate for. Pass FREE_FAMILIES
 *   when Pro is inactive; pass ALL_FAMILIES when Pro is active.
 * @param rules  The readiness rule dataset. Defaults to READINESS_RULES.
 */
export function generateFamilyReadiness(
  trip: Trip,
  days: readonly Day[],
  items: readonly Item[],
  existingChecks: readonly Check[],
  activeFamilies: readonly ReadinessFamily[],
  todayISO: string,
  rules: readonly ReadinessRule[] = READINESS_RULES,
): FamilyReadinessPlan {
  const familySet = new Set(activeFamilies);
  const tripItems = items.filter((i) => i.tripId === trip.id);
  const tripDays = days.filter((d) => d.tripId === trip.id);

  const desired = new Map<string, Check>();

  for (const entry of entryEvents(tripDays, tripItems)) {
    if (isHomePlace(entry.country)) continue;
    for (const rule of rules) {
      if (rule.country !== entry.country) continue;
      if (!familySet.has(rule.family)) continue;
      if (!seasonMatches(rule, entry.entryDate)) continue;
      const key = keyOf(rule.id, entry.country, entry.entryDate);
      if (!desired.has(key)) {
        desired.set(key, buildFamilyCheck(trip, rule, entry, todayISO));
      }
    }
  }

  // Filter existing to only family-generated checks (sourceRef matches
  // a readiness rule id, not an entry rule id).
  const ruleIds = new Set(rules.map((r) => r.id));
  const existing = existingChecks.filter(
    (c) =>
      c.tripId === trip.id &&
      c.generated === true &&
      c.sourceRef !== undefined &&
      ruleIds.has(c.sourceRef),
  );

  const byKey = new Map<string, Check>();
  for (const c of existing) {
    if (c.sourceRef && c.country) {
      byKey.set(keyOf(c.sourceRef, c.country, c.deadline), c);
    }
  }

  const create: Check[] = [];
  const keep: Check[] = [];
  const retire: Check[] = [];
  const matched = new Set<string>();

  for (const [key, want] of desired) {
    const found = byKey.get(key);
    if (found) {
      keep.push(found);
      matched.add(key);
    } else {
      create.push(want);
    }
  }

  for (const c of existing) {
    const key =
      c.sourceRef && c.country
        ? keyOf(c.sourceRef, c.country, c.deadline)
        : null;
    if (key !== null && matched.has(key)) continue;
    if (c.done === true) keep.push(c);
    else retire.push(c);
  }

  return { create, keep, retire };
}

/**
 * Per-family count of generated checks for a country.
 */
export function familyReadinessForCountry(
  checks: readonly Check[],
  country: string,
  rules: readonly ReadinessRule[] = READINESS_RULES,
): Map<ReadinessFamily, { ready: number; total: number }> {
  const ruleMap = new Map<string, ReadinessFamily>();
  for (const r of rules) ruleMap.set(r.id, r.family);

  const counts = new Map<ReadinessFamily, { ready: number; total: number }>();
  for (const c of checks) {
    if (c.generated !== true || c.country !== country || !c.sourceRef) continue;
    const family = ruleMap.get(c.sourceRef);
    if (!family) continue;
    let entry = counts.get(family);
    if (!entry) {
      entry = { ready: 0, total: 0 };
      counts.set(family, entry);
    }
    entry.total += 1;
    if (c.done === true) entry.ready += 1;
  }
  return counts;
}

/**
 * Overall readiness across all families for the whole trip.
 */
export function overallFamilyReadiness(
  checks: readonly Check[],
  tripId: string,
  rules: readonly ReadinessRule[] = READINESS_RULES,
): Map<ReadinessFamily, { ready: number; total: number }> {
  const ruleMap = new Map<string, ReadinessFamily>();
  for (const r of rules) ruleMap.set(r.id, r.family);

  const counts = new Map<ReadinessFamily, { ready: number; total: number }>();
  for (const c of checks) {
    if (c.generated !== true || c.tripId !== tripId || !c.sourceRef) continue;
    const family = ruleMap.get(c.sourceRef);
    if (!family) continue;
    let entry = counts.get(family);
    if (!entry) {
      entry = { ready: 0, total: 0 };
      counts.set(family, entry);
    }
    entry.total += 1;
    if (c.done === true) entry.ready += 1;
  }
  return counts;
}

/**
 * Checks for a specific family for a trip, for the drill-down view.
 */
export function checksForFamily(
  checks: readonly Check[],
  tripId: string,
  family: ReadinessFamily,
  rules: readonly ReadinessRule[] = READINESS_RULES,
): Check[] {
  const ruleIds = new Set(
    rules.filter((r) => r.family === family).map((r) => r.id),
  );
  return checks.filter(
    (c) =>
      c.tripId === tripId &&
      c.generated === true &&
      c.sourceRef !== undefined &&
      ruleIds.has(c.sourceRef),
  );
}

/**
 * Countries the trip enters, away from home, that have no readiness list yet (ruling R66-1). The
 * Trip Readiness card names them instead of staying silent, so a traveler is not left thinking
 * "nothing listed" means "nothing to check".
 */
export function countriesWithoutReadiness(
  days: readonly Day[],
  items: readonly Item[],
  rules: readonly ReadinessRule[] = READINESS_RULES,
): string[] {
  const covered = new Set(rules.map((r) => r.country));
  const out: string[] = [];
  for (const e of entryEvents(days, items)) {
    if (isHomePlace(e.country) || covered.has(e.country) || out.includes(e.country)) continue;
    out.push(e.country);
  }
  return out;
}

/** The plain line for those countries, or '' when there are none. */
export function readinessGapLine(countries: readonly string[]): string {
  if (countries.length === 0) return '';
  const list = countries.length === 1 ? countries[0] : countries.slice(0, -1).join(', ') + ' and ' + countries[countries.length - 1];
  return 'No vaccination, eSIM, cash, insurance or packing list for ' + list + ' yet. Check official sources before you go.';
}
