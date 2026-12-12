// Practical readiness rules: health, visas, money, connectivity, sockets. Data only, shipped in the
// app, zero cost: no paid API and no continuous checking. core/readiness-items.ts computes dated
// items from the itinerary against this table.
//
// What this table is: a planning source, not a verification. Every entry carries the official page a
// traveler should confirm against (`sourceUrl`) and the date the entry was written (`writtenAt`). The
// same staleness policy as entry-rules.ts applies (fresh to 90 days, stale to 180, then expired: an
// expired entry raises only a generic "check the official page" item, with no quoted numbers).
// Health lines are a prompt to talk to a travel clinic, never advice: vaccines and malaria
// prevention are a clinician's call, and the app never names a drug or a dose.
// Every figure written here must be confirmed by the owner or Orion against the source before the
// layer is trusted; the table is meant to be edited, and a wrong entry is fixed here and nowhere else.

import { STALE_AFTER_DAYS, EXPIRED_AFTER_DAYS, type RuleStaleness } from './entry-rules';

export interface Sourced {
  /** Official page to confirm against. Never a blog or an agency. */
  sourceUrl: string;
  /** ISO date this entry was written. */
  writtenAt: string;
}

export type VaccineId = 'hep-a' | 'typhoid' | 'japanese-encephalitis' | 'rabies-pre';

export interface VaccineCourse {
  id: VaccineId;
  name: string;
  /** Doses in the usual primary course. */
  doses: number;
  /** Days from the first dose to the last (28 for two doses four weeks apart; 0 for one dose). */
  spanDays: number;
  /** Days wanted between the last dose and departure for it to count. */
  leadDays: number;
  /** One plain line about why it comes up. */
  why: string;
}

export const VACCINES: Readonly<Record<VaccineId, VaccineCourse>> = {
  'hep-a': { id: 'hep-a', name: 'Hepatitis A', doses: 1, spanDays: 0, leadDays: 14, why: 'spread by food and water' },
  typhoid: { id: 'typhoid', name: 'Typhoid', doses: 1, spanDays: 0, leadDays: 14, why: 'spread by food and water' },
  'japanese-encephalitis': {
    id: 'japanese-encephalitis',
    name: 'Japanese encephalitis',
    doses: 2,
    spanDays: 28,
    leadDays: 7,
    why: 'spread by mosquitoes, mostly in rural and farming areas',
  },
  'rabies-pre': {
    id: 'rabies-pre',
    name: 'Rabies (before exposure)',
    doses: 2,
    spanDays: 7,
    leadDays: 7,
    why: 'dogs and monkeys can carry it and care may be far away',
  },
};

/** When a vaccine comes up for a country. */
export interface VaccineWhen {
  vaccine: VaccineId;
  /** 'always': every trip to the country. 'stay': from minStayDays in the country. 'animals': from minStayDays or when the plan has animal or remote activities. */
  when: 'always' | 'stay' | 'animals';
  minStayDays?: number;
}

export type MalariaPosture = 'none' | 'some-regions';

export interface HealthRule extends Sourced {
  country: string;
  vaccines: readonly VaccineWhen[];
  malaria: MalariaPosture;
  /** Where the malaria question matters, in one line. */
  malariaNote?: string;
}

const cdc = (slug: string): string => 'https://wwwnc.cdc.gov/travel/destinations/traveler/none/' + slug;
const W = '2026-12-12';

const foodWater: VaccineWhen[] = [
  { vaccine: 'hep-a', when: 'always' },
  { vaccine: 'typhoid', when: 'always' },
];
const je = (days: number): VaccineWhen => ({ vaccine: 'japanese-encephalitis', when: 'stay', minStayDays: days });
const rabies = (days: number): VaccineWhen => ({ vaccine: 'rabies-pre', when: 'animals', minStayDays: days });

export const HEALTH_RULES: readonly HealthRule[] = [
  { country: 'Thailand', vaccines: [...foodWater, je(30), rabies(30)], malaria: 'some-regions', malariaNote: 'mainly provinces on the borders; rare in Bangkok, Chiang Mai and Phuket, and none reported on the Krabi islands or in Pattaya', sourceUrl: cdc('thailand'), writtenAt: W },
  { country: 'Cambodia', vaccines: [...foodWater, je(30), rabies(30)], malaria: 'some-regions', malariaNote: 'pockets in rural and forested areas; none or negligible in Phnom Penh, Siem Reap and the main Angkor area', sourceUrl: cdc('cambodia'), writtenAt: W },
  { country: 'Vietnam', vaccines: [...foodWater, je(30), rabies(30)], malaria: 'some-regions', malariaNote: 'rural areas only; none in Hanoi, Ho Chi Minh City, Da Nang or Nha Trang', sourceUrl: cdc('vietnam'), writtenAt: W },
  { country: 'Laos', vaccines: [...foodWater, je(30), rabies(30)], malaria: 'some-regions', malariaNote: 'mainly the southern provinces; none in Luang Prabang or Vientiane', sourceUrl: cdc('laos'), writtenAt: W },
  { country: 'Indonesia', vaccines: [...foodWater, je(30), rabies(30)], malaria: 'some-regions', malariaNote: 'eastern Indonesia and rural parts of Kalimantan, Lombok, Sulawesi and Sumatra; none in Jakarta, Ubud or the Bali and Java resort areas', sourceUrl: cdc('indonesia'), writtenAt: W },
  { country: 'India', vaccines: [...foodWater, je(30), rabies(30)], malaria: 'some-regions', malariaNote: 'listed throughout the country below 2,000 m, including big cities; some northern states are clear', sourceUrl: cdc('india'), writtenAt: W },
  { country: 'Nepal', vaccines: [...foodWater, je(30), rabies(30)], malaria: 'some-regions', malariaNote: 'the far west provinces below 2,000 m; none in Kathmandu, Pokhara or on typical Himalayan treks', sourceUrl: cdc('nepal'), writtenAt: W },
  { country: 'Philippines', vaccines: [...foodWater, je(30), rabies(30)], malaria: 'some-regions', malariaNote: 'Palawan and the Mindanao islands; none in metro Manila and other urban areas', sourceUrl: cdc('philippines'), writtenAt: W },
  { country: 'Mexico', vaccines: [...foodWater, rabies(30)], malaria: 'some-regions', malariaNote: 'Campeche, Chiapas and southern Chihuahua; rare in a few other states; none on the US border', sourceUrl: cdc('mexico'), writtenAt: W },
  { country: 'Japan', vaccines: [je(30)], malaria: 'none', sourceUrl: cdc('japan'), writtenAt: W },
];

// ---------------------------------------------------------------- visas

export interface VisaRule extends Sourced {
  country: string;
  /** How visitors commonly get in. Depends on the passport; the app never claims it for the traveler. */
  routes: string;
  /** A planning buffer in days before departure to sort it out. Not the official processing time. */
  bufferDays: number;
  /** Official application or information page. */
  applyUrl: string;
}

export const VISA_RULES: readonly VisaRule[] = [
  { country: 'India', routes: 'an online eVisa for many passports', bufferDays: 21, applyUrl: 'https://indianvisaonline.gov.in', sourceUrl: 'https://indianvisaonline.gov.in', writtenAt: W },
  { country: 'Indonesia', routes: 'a visa on arrival or an online application, depending on the passport', bufferDays: 14, applyUrl: 'https://evisa.imigrasi.go.id', sourceUrl: 'https://evisa.imigrasi.go.id', writtenAt: W },
  { country: 'Nepal', routes: 'a visa on arrival for many passports, with an online form to start it', bufferDays: 7, applyUrl: 'https://nepaliport.immigration.gov.np', sourceUrl: 'https://nepaliport.immigration.gov.np', writtenAt: W },
  { country: 'Laos', routes: 'a visa on arrival or an eVisa, depending on the passport', bufferDays: 14, applyUrl: 'https://laoevisa.gov.la', sourceUrl: 'https://laoevisa.gov.la', writtenAt: W },
  { country: 'Philippines', routes: 'visa free stays for many passports, sometimes with an online travel form', bufferDays: 7, applyUrl: 'https://etravel.gov.ph', sourceUrl: 'https://etravel.gov.ph', writtenAt: W },
];

// ---------------------------------------------------------------- money

export type CashPosture = 'cash-heavy' | 'mixed' | 'card-friendly';

export interface MoneyRule extends Sourced {
  country: string;
  posture: CashPosture;
  /** Small bills or coins matter (markets, tuk tuks, tips, toilets). */
  smallBills: boolean;
  /** One line of local texture, if any. */
  note?: string;
}

const MONEY_SRC = 'https://travel.state.gov/content/travel/en/international-travel.html';

export const MONEY_RULES: readonly MoneyRule[] = [
  { country: 'Thailand', posture: 'mixed', smallBills: true, note: 'cards work in cities and malls; markets, street food and small boats want cash', sourceUrl: MONEY_SRC, writtenAt: W },
  { country: 'Cambodia', posture: 'cash-heavy', smallBills: true, note: 'US dollars and riel are both used, and change is given in riel', sourceUrl: MONEY_SRC, writtenAt: W },
  { country: 'Vietnam', posture: 'cash-heavy', smallBills: true, note: 'cards in hotels and bigger restaurants; most else is cash', sourceUrl: MONEY_SRC, writtenAt: W },
  { country: 'Laos', posture: 'cash-heavy', smallBills: true, note: 'cards are rare outside a few hotels; ATMs have low limits', sourceUrl: MONEY_SRC, writtenAt: W },
  { country: 'Indonesia', posture: 'mixed', smallBills: true, note: 'cards in tourist areas; cash for warungs, scooters and small shops', sourceUrl: MONEY_SRC, writtenAt: W },
  { country: 'India', posture: 'mixed', smallBills: true, note: 'cards in cities; small notes for autos, tips and snacks; digital wallets mostly need a local number', sourceUrl: MONEY_SRC, writtenAt: W },
  { country: 'Nepal', posture: 'cash-heavy', smallBills: true, note: 'ATMs run dry and limits are low; carry cash into the mountains', sourceUrl: MONEY_SRC, writtenAt: W },
  { country: 'Philippines', posture: 'cash-heavy', smallBills: true, note: 'cards in malls and hotels; cash on islands and for tricycles', sourceUrl: MONEY_SRC, writtenAt: W },
  { country: 'Mexico', posture: 'mixed', smallBills: true, note: 'cards in cities and resorts; pesos in small bills for taxis, tips and street food', sourceUrl: MONEY_SRC, writtenAt: W },
  { country: 'Japan', posture: 'mixed', smallBills: false, note: 'cards are common now, but small shops, shrines and some restaurants still want cash', sourceUrl: MONEY_SRC, writtenAt: W },
];

// ------------------------------------------------------------ connectivity

/** Countries a single regional eSIM plan commonly covers. A plan's real list is the provider's: the app says so. */
export const ESIM_REGIONS: Readonly<Record<string, readonly string[]>> = {
  'Southeast Asia': ['Thailand', 'Cambodia', 'Vietnam', 'Laos', 'Indonesia', 'Philippines', 'Malaysia', 'Singapore'],
  'South Asia': ['India', 'Nepal', 'Sri Lanka'],
  Europe: ['France', 'Germany', 'Spain', 'Italy', 'Portugal', 'Netherlands', 'Belgium', 'Austria', 'Switzerland', 'Greece', 'Czech Republic', 'Poland', 'Hungary', 'Croatia', 'Norway', 'Sweden', 'Denmark', 'Finland', 'Iceland'],
  'North America': ['United States', 'Canada', 'Mexico'],
};

// ----------------------------------------------------------------- sockets

/** Plug types by country, as commonly listed. Used only to say an adapter is probably needed. */
export const PLUG_TYPES: Readonly<Record<string, readonly string[]>> = {
  'United States': ['A', 'B'], Canada: ['A', 'B'], Mexico: ['A', 'B'], Japan: ['A', 'B'],
  'United Kingdom': ['G'], Ireland: ['G'], Australia: ['I'], 'New Zealand': ['I'],
  Germany: ['C', 'F'], France: ['C', 'E'], Netherlands: ['C', 'F'], Spain: ['C', 'F'], Italy: ['C', 'F', 'L'], Portugal: ['C', 'F'],
  Thailand: ['A', 'B', 'C', 'F', 'O'], Cambodia: ['A', 'C', 'G'], Vietnam: ['A', 'C'], Laos: ['A', 'B', 'C', 'E', 'F'],
  Indonesia: ['C', 'F'], India: ['C', 'D', 'M'], Nepal: ['C', 'D', 'M'], Philippines: ['A', 'B', 'C'],
};
export const PLUGS_SOURCE: Sourced = { sourceUrl: 'https://www.iec.ch/world-plugs', writtenAt: W };

// --------------------------------------------------------------- staleness

const DAY_MS = 86_400_000;

/** Same policy as entry rules, over any dated entry. An unreadable date reads as expired. */
export function entryStaleness(entry: Sourced, todayISO: string): RuleStaleness {
  const from = Date.parse(entry.writtenAt + 'T00:00:00Z');
  const to = Date.parse(todayISO + 'T00:00:00Z');
  if (Number.isNaN(from) || Number.isNaN(to)) return 'expired';
  const age = Math.floor((to - from) / DAY_MS);
  if (age > EXPIRED_AFTER_DAYS) return 'expired';
  if (age > STALE_AFTER_DAYS) return 'stale';
  return 'fresh';
}

export function healthRuleFor(country: string): HealthRule | undefined {
  return HEALTH_RULES.find((r) => r.country === country);
}
export function visaRuleFor(country: string): VisaRule | undefined {
  return VISA_RULES.find((r) => r.country === country);
}
export function moneyRuleFor(country: string): MoneyRule | undefined {
  return MONEY_RULES.find((r) => r.country === country);
}
