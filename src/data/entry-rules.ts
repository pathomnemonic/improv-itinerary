// Entry rules: curated reference data for the readiness generator
// (see core/readiness-gen.ts). One rule per (country, form). Values come
// from the handbook and the content atlas (docs/content-atlas.md); every
// rule carries the official source it was checked against and the date it
// was checked, because this data goes stale and the staleness policy is
// part of the data:
//
//   age <= 90 days   fresh:   the generator builds the specific check.
//   age 91..180 days stale:   the check still builds, but its title names
//                             the date the rule was last checked, so the
//                             card can show its check date and read as
//                             guidance rather than settled fact.
//   age > 180 days   expired: the generator must NOT build a deadline from
//                             the rule. It emits a generic "Confirm entry
//                             requirements" check for the country instead.
//
// A refresh that cannot reach the official source leaves verifiedAt
// untouched (no silent date bumps).

export type EntryDeadlineBasis = 'arrival' | 'departure';
export type EntryAppliesWhen = 'flight-in' | 'land-in' | 'any';

export interface EntryRule {
  id: string;
  country: string;
  formName: string;
  /** Days before entry that the filing window opens. */
  windowDays: number;
  /**
   * What the deadline anchors to. 'arrival': file by the arrival day.
   * 'departure': the approval must be in hand before the traveler sets
   * out (an apply ahead rule, e.g. an eVisa). The generator sets the
   * check deadline to the entry date either way; the basis changes the
   * wording of the check, not the date.
   */
  deadlineBasis: EntryDeadlineBasis;
  /** Which kind of entry the rule applies to. 'any' covers both. */
  appliesWhen: EntryAppliesWhen;
  /** Official government or immigration page only. Never a blog or agency. */
  sourceUrl: string;
  /** ISO date the rule was last checked against sourceUrl. */
  verifiedAt: string;
  notes: string;
}

export const STALE_AFTER_DAYS = 90;
export const EXPIRED_AFTER_DAYS = 180;

export type RuleStaleness = 'fresh' | 'stale' | 'expired';

const DAY_MS = 86_400_000;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})/;

function dateMs(iso: string): number | null {
  const m = DATE_RE.exec(iso ?? '');
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ms = Date.UTC(y, mo - 1, d);
  const back = new Date(ms);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) {
    return null;
  }
  return ms;
}

/**
 * Whole days between the rule's verifiedAt and todayISO. An unparseable
 * date on either side returns Infinity, so a broken rule reads as expired
 * and the generator falls back to the generic check instead of building a
 * deadline on data nobody can date.
 */
export function ruleAgeDays(rule: EntryRule, todayISO: string): number {
  const from = dateMs(rule.verifiedAt);
  const to = dateMs(todayISO);
  if (from === null || to === null) return Number.POSITIVE_INFINITY;
  return Math.floor((to - from) / DAY_MS);
}

export function ruleStaleness(rule: EntryRule, todayISO: string): RuleStaleness {
  const age = ruleAgeDays(rule, todayISO);
  if (age > EXPIRED_AFTER_DAYS) return 'expired';
  if (age > STALE_AFTER_DAYS) return 'stale';
  return 'fresh';
}

/** Seed rules, all verified 2026-11-28 against the official sources. */
export const ENTRY_RULES: readonly EntryRule[] = [
  {
    id: 'th-tdac',
    country: 'Thailand',
    formName: 'TDAC',
    windowDays: 3,
    deadlineBasis: 'arrival',
    appliesWhen: 'any',
    sourceUrl: 'https://tdac.immigration.go.th',
    verifiedAt: '2026-11-28',
    notes:
      'Thailand Digital Arrival Card. Submit within the 3 days before arrival; applies to arrivals by air and by land.',
  },
  {
    id: 'kh-earrival',
    country: 'Cambodia',
    formName: 'e-Arrival',
    windowDays: 7,
    deadlineBasis: 'arrival',
    appliesWhen: 'any',
    sourceUrl: 'https://www.arrival.gov.kh',
    verifiedAt: '2026-11-28',
    notes:
      'Cambodia e-Arrival. Submit within the 7 days before arrival; replaces the paper arrival card.',
  },
  {
    id: 'vn-evisa',
    country: 'Vietnam',
    formName: 'eVisa',
    windowDays: 30,
    deadlineBasis: 'departure',
    appliesWhen: 'any',
    sourceUrl: 'https://evisa.xuatnhapcanh.gov.vn',
    verifiedAt: '2026-11-28',
    notes:
      'Vietnam eVisa. An apply ahead rule: apply up to 30 days before entry and hold the approval before departing; entry and exit are through the ports named on the grant.',
  },
  {
    id: 'in-earrival',
    country: 'India',
    formName: 'e-Arrival Card',
    windowDays: 3,
    deadlineBasis: 'arrival',
    appliesWhen: 'any',
    sourceUrl: 'https://indianvisaonline.gov.in',
    verifiedAt: '2026-11-28',
    notes:
      'India e-Arrival Card. Submit within the 3 days before arrival; separate from the visa itself.',
  },
  {
    id: 'jp-visit-japan-web',
    country: 'Japan',
    formName: 'Visit Japan Web',
    windowDays: 14,
    deadlineBasis: 'arrival',
    appliesWhen: 'flight-in',
    sourceUrl: 'https://www.vjw.digital.go.jp',
    verifiedAt: '2026-11-28',
    notes:
      'Visit Japan Web. Register the arrival procedures up to 14 days before arrival so immigration and customs QR codes are ready on landing.',
  },
  {
    id: 'mx-fmm',
    country: 'Mexico',
    formName: 'FMM',
    windowDays: 30,
    deadlineBasis: 'arrival',
    appliesWhen: 'any',
    sourceUrl: 'https://www.inm.gob.mx',
    verifiedAt: '2026-11-28',
    notes:
      'Forma Migratoria Multiple. The electronic FMM can be completed ahead, within 30 days of entry; keep the stamped half for exit.',
  },
];
