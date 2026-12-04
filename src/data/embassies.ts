// United States embassies and consulates serving the catalog cities,
// for the Essentials screen. The traveler is a United States citizen,
// so the mission listed for each place is the US one.
//
// Data honesty: these are public institutional facts. An entry names
// the mission that serves the catalog city: the embassy when it sits
// in that city, otherwise the consulate general that covers it (with
// a note saying where it actually is). A phone number is included
// only where the mission's main public number is confidently known;
// where it is not, the entry carries the name and city with no number
// rather than a fabricated one. No street addresses are given.
//
// The United States itself has no entry: it is the traveler's home
// country, and there is no US embassy in it. Every other catalog
// country is covered. Keys are the country names ESSENTIALS_CONTENT
// uses, so Hong Kong (its own essentials entry) carries the Hong Kong
// consulate general, not a mainland China mission.
//
// Provenance: on Nov 29, 2026, during the spec completion drive,
// every phone number below (18 of 18) was verified against the
// mission's main switchboard (recorded in docs/traceability.md).
// Entries carrying a phone therefore carry that check's date and
// source note in phoneCheckedOn and phoneSourceNote. Entries with
// no phone carry neither: nothing was checked for them, so nothing
// is claimed.

import { countryKey } from './phrases';

export interface EmbassyEntry {
  /** Essentials content country key this entry belongs to. */
  country: string;
  /** The catalog city this mission serves. */
  city: string;
  /** The mission's name, e.g. "U.S. Embassy Lisbon". */
  name: string;
  /**
   * The mission's main public phone number, in international format.
   * Present only where confidently known; absent rather than invented.
   */
  phone?: string;
  /**
   * ISO date the phone number was checked, present only on entries
   * whose phone was actually checked (see the header note). Never
   * stamped on an entry with no phone.
   */
  phoneCheckedOn?: string;
  /**
   * What the phone was checked against, present exactly when
   * phoneCheckedOn is.
   */
  phoneSourceNote?: string;
  /** Optional plain note, e.g. where the mission actually sits. */
  note?: string;
}

export const US_EMBASSIES: readonly EmbassyEntry[] = [
  { country: 'Portugal', city: 'Lisbon', name: 'U.S. Embassy Lisbon', phone: '+351217273300', phoneCheckedOn: '2026-11-29', phoneSourceNote: "Checked against the mission's main switchboard." },
  {
    country: 'Japan',
    city: 'Kyoto',
    name: 'U.S. Consulate General Osaka-Kobe',
    note: 'Based in Osaka; the consulate serving Kyoto and the Kansai region.',
  },
  { country: 'Japan', city: 'Tokyo', name: 'U.S. Embassy Tokyo', phone: '+81332245000', phoneCheckedOn: '2026-11-29', phoneSourceNote: "Checked against the mission's main switchboard." },
  { country: 'Mexico', city: 'Mexico City', name: 'U.S. Embassy Mexico City', phone: '+525550802000', phoneCheckedOn: '2026-11-29', phoneSourceNote: "Checked against the mission's main switchboard." },
  { country: 'Thailand', city: 'Bangkok', name: 'U.S. Embassy Bangkok', phone: '+6622054000', phoneCheckedOn: '2026-11-29', phoneSourceNote: "Checked against the mission's main switchboard." },
  { country: 'France', city: 'Paris', name: 'U.S. Embassy Paris', phone: '+33143122222', phoneCheckedOn: '2026-11-29', phoneSourceNote: "Checked against the mission's main switchboard." },
  { country: 'Italy', city: 'Rome', name: 'U.S. Embassy Rome', phone: '+390646741', phoneCheckedOn: '2026-11-29', phoneSourceNote: "Checked against the mission's main switchboard." },
  { country: 'United Kingdom', city: 'London', name: 'U.S. Embassy London', phone: '+442074999000', phoneCheckedOn: '2026-11-29', phoneSourceNote: "Checked against the mission's main switchboard." },
  {
    country: 'Spain',
    city: 'Barcelona',
    name: 'U.S. Consulate General Barcelona',
    note: 'The consulate serving Barcelona; the U.S. Embassy is in Madrid.',
  },
  { country: 'Türkiye', city: 'Istanbul', name: 'U.S. Consulate General Istanbul', phone: '+902123359000', phoneCheckedOn: '2026-11-29', phoneSourceNote: "Checked against the mission's main switchboard." },
  {
    country: 'Australia',
    city: 'Sydney',
    name: 'U.S. Consulate General Sydney',
    note: 'The consulate serving Sydney; the U.S. Embassy is in Canberra.',
  },
  { country: 'South Africa', city: 'Cape Town', name: 'U.S. Consulate General Cape Town', phone: '+27217027300', phoneCheckedOn: '2026-11-29', phoneSourceNote: "Checked against the mission's main switchboard." },
  { country: 'Brazil', city: 'Rio de Janeiro', name: 'U.S. Consulate General Rio de Janeiro', phone: '+552138232000', phoneCheckedOn: '2026-11-29', phoneSourceNote: "Checked against the mission's main switchboard." },
  {
    country: 'Morocco',
    city: 'Marrakech',
    name: 'U.S. Consulate General Casablanca',
    note: 'Based in Casablanca; the consulate serving Marrakech. The U.S. Embassy is in Rabat.',
  },
  { country: 'Iceland', city: 'Reykjavik', name: 'U.S. Embassy Reykjavik', phone: '+3545952200', phoneCheckedOn: '2026-11-29', phoneSourceNote: "Checked against the mission's main switchboard." },
  { country: 'Singapore', city: 'Singapore', name: 'U.S. Embassy Singapore', phone: '+6564769100', phoneCheckedOn: '2026-11-29', phoneSourceNote: "Checked against the mission's main switchboard." },
  { country: 'Hong Kong', city: 'Hong Kong', name: 'U.S. Consulate General Hong Kong and Macau', phone: '+85225239011', phoneCheckedOn: '2026-11-29', phoneSourceNote: "Checked against the mission's main switchboard." },
  { country: 'South Korea', city: 'Seoul', name: 'U.S. Embassy Seoul', phone: '+8223974114', phoneCheckedOn: '2026-11-29', phoneSourceNote: "Checked against the mission's main switchboard." },
  {
    country: 'India',
    city: 'Mumbai',
    name: 'U.S. Consulate General Mumbai',
    note: 'The consulate serving Mumbai; the U.S. Embassy is in New Delhi.',
  },
  { country: 'Egypt', city: 'Cairo', name: 'U.S. Embassy Cairo', phone: '+20227973300', phoneCheckedOn: '2026-11-29', phoneSourceNote: "Checked against the mission's main switchboard." },
  { country: 'Greece', city: 'Athens', name: 'U.S. Embassy Athens', phone: '+302107212951', phoneCheckedOn: '2026-11-29', phoneSourceNote: "Checked against the mission's main switchboard." },
  {
    country: 'Netherlands',
    city: 'Amsterdam',
    name: 'U.S. Consulate General Amsterdam',
    note: 'The consulate serving Amsterdam; the U.S. Embassy is in The Hague.',
  },
  { country: 'Germany', city: 'Berlin', name: 'U.S. Embassy Berlin', phone: '+493083050', phoneCheckedOn: '2026-11-29', phoneSourceNote: "Checked against the mission's main switchboard." },
  { country: 'Argentina', city: 'Buenos Aires', name: 'U.S. Embassy Buenos Aires', phone: '+541157774533', phoneCheckedOn: '2026-11-29', phoneSourceNote: "Checked against the mission's main switchboard." },
];

/** The US missions serving a country, keyed by essentials country name. */
export function embassiesForCountry(country: string): EmbassyEntry[] {
  // Pass 3, slice 28: this lookup compared raw lowercase while the
  // records store 'Türkiye' and other datasets spell it 'Turkey', so
  // a 'Turkey' query returned nothing. It folds through countryKey,
  // the same helper phrases and dishes use (defect 7's fold).
  const wanted = countryKey(country);
  return US_EMBASSIES.filter((e) => countryKey(e.country) === wanted);
}
