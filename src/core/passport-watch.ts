// Passport validity watch. Pure. Many countries want months of validity left when you arrive or leave.
// This compares the passport's expiry (entered by the traveler, device local) to the trip's end and to
// the country rules written below. The rules are the commonly published ones, a source and not a
// verification: each finding says to check the official page, and a country with no written rule only
// gets the general note. Nothing is ever claimed about an entry decision.

import { countryForPlace, canonicalCountry } from '../data/gazetteer';

/** Months of validity usually asked for beyond the planned departure. */
export const VALIDITY_MONTHS: Record<string, number> = {
  Thailand: 6,
  Indonesia: 6,
  Vietnam: 6,
  'United Arab Emirates': 6,
  Germany: 3, France: 3, Spain: 3, Italy: 3, Portugal: 3, Netherlands: 3, Greece: 3, Austria: 3, Belgium: 3,
  'Czech Republic': 3, Switzerland: 3, Iceland: 3, Norway: 3, Sweden: 3, Denmark: 3, Finland: 3, Poland: 3, Hungary: 3, Croatia: 3,
};

export interface PassportFinding {
  severity: 'warn' | 'note';
  text: string;
}

function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + months, d));
  return t.toISOString().slice(0, 10);
}

function validDate(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
}

export function passportFindings(input: { expiryISO: string; tripEndISO: string; destinations: readonly string[] }): PassportFinding[] {
  const { expiryISO, tripEndISO } = input;
  if (!validDate(expiryISO) || !validDate(tripEndISO)) return [];
  const out: PassportFinding[] = [];
  if (expiryISO < tripEndISO) {
    return [{ severity: 'warn', text: 'Your passport expires on ' + expiryISO + ', before this trip ends on ' + tripEndISO + '. Renew it before you go.' }];
  }
  const seen = new Set<string>();
  let needed = 0;
  for (const dest of input.destinations) {
    const c = countryForPlace(dest) ?? canonicalCountry(dest);
    if (!c || seen.has(c)) continue;
    seen.add(c);
    const months = VALIDITY_MONTHS[c];
    if (!months) continue;
    needed = Math.max(needed, months);
    if (expiryISO < addMonths(tripEndISO, months)) {
      out.push({ severity: 'warn', text: c + ' usually wants ' + months + ' months of passport validity left after you leave. Yours runs out on ' + expiryISO + '. Check the official entry page.' });
    }
  }
  if (!out.length && !needed && expiryISO < addMonths(tripEndISO, 6)) {
    out.push({ severity: 'note', text: 'Your passport has under six months left after this trip. Some countries refuse entry below that, so check the rules for where you are going.' });
  }
  return out;
}
