// Readiness context for the replan prompt payload.
//
// Builds a compact summary of the trip's readiness state (countries,
// open items per family) so the replan engine can surface readiness
// changes when a country swap happens.

import type { Check } from './types';
import {
  READINESS_RULES,
  FAMILY_LABELS,
  type ReadinessFamily,
  type ReadinessRule,
} from '../data/readiness-rules';
import { ENTRY_RULES } from '../data/entry-rules';

export interface ReadinessContext {
  /** One line per country with open items, e.g.
   *  "Thailand: 2 open (Vaccination: 1, Cash: 1)" */
  lines: string[];
  /** Countries that have any readiness items (entry or family). */
  countries: string[];
}

export function buildReadinessContext(
  checks: readonly Check[],
  tripId: string,
  rules: readonly ReadinessRule[] = READINESS_RULES,
): ReadinessContext {
  // Build a map from sourceRef → family for family rules, and also
  // recognize entry rule sourceRefs as 'entry-forms'.
  const entryRuleIds = new Set(ENTRY_RULES.map((r) => r.id));
  const familyRuleMap = new Map<string, ReadinessFamily>();
  for (const r of rules) familyRuleMap.set(r.id, r.family);

  const tripChecks = checks.filter(
    (c) => c.tripId === tripId && c.generated === true,
  );

  // Group by country
  const byCountry = new Map<
    string,
    { open: number; byFamily: Map<string, number> }
  >();

  for (const c of tripChecks) {
    if (!c.country) continue;
    let entry = byCountry.get(c.country);
    if (!entry) {
      entry = { open: 0, byFamily: new Map() };
      byCountry.set(c.country, entry);
    }
    if (c.done !== true) {
      entry.open += 1;
      let familyLabel = 'Entry forms';
      if (c.sourceRef && familyRuleMap.has(c.sourceRef)) {
        familyLabel =
          FAMILY_LABELS[familyRuleMap.get(c.sourceRef)!] ??
          c.sourceRef;
      } else if (c.sourceRef && entryRuleIds.has(c.sourceRef)) {
        familyLabel = 'Entry forms';
      }
      entry.byFamily.set(
        familyLabel,
        (entry.byFamily.get(familyLabel) ?? 0) + 1,
      );
    }
  }

  const countries = [...byCountry.keys()].sort();
  const lines: string[] = [];
  for (const country of countries) {
    const entry = byCountry.get(country)!;
    if (entry.open === 0) continue;
    const parts: string[] = [];
    for (const [fam, count] of entry.byFamily) {
      parts.push(fam + ': ' + count);
    }
    lines.push(
      country +
        ': ' +
        entry.open +
        ' open' +
        (parts.length ? ' (' + parts.join(', ') + ')' : ''),
    );
  }

  return { lines, countries };
}
