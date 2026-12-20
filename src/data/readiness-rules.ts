// Readiness rules: bundled static dataset for the five readiness families.
//
// Shape follows src/data/entry-rules.ts: one record per (country, family),
// each with a source note, a checkedAt date, and sample data written for
// this build. Every entry is a prompt to check, never a medical directive,
// official instruction, or insurance recommendation.
//
// NO OTA CONFIG PULL EXISTS IN THIS REPO. This file is the update point.
// To refresh a record, edit it here, update checkedAt, and rebuild. The
// staleness policy from entry-rules.ts applies identically: fresh ≤ 90 d,
// stale 91..180 d (title names the check date), expired > 180 d (generic
// "confirm" check instead of a specific item).
//
// Families:
//   vaccination  — recommended or required vaccinations / health prep
//   esim         — connectivity and SIM advice
//   cash         — currency and cash advice
//   insurance    — travel insurance prompts
//   packing      — country/climate-specific packing additions
//
// Pro gating decision (stated in plain words):
//   vaccination and packing  → FREE tier, always generated.
//   cash                     → FREE tier, always generated.
//   esim and insurance       → PRO-gated. When ProState.active is false
//     the generator skips these two families entirely. Gated through the
//     existing ProState read path in src/services/pro.ts only; no new
//     gate helper is invented.

export type ReadinessFamily =
  | 'vaccination'
  | 'esim'
  | 'cash'
  | 'insurance'
  | 'packing';

export const FREE_FAMILIES: readonly ReadinessFamily[] = [
  'vaccination',
  'cash',
  'packing',
];

export const PRO_FAMILIES: readonly ReadinessFamily[] = [
  'esim',
  'insurance',
];

export const ALL_FAMILIES: readonly ReadinessFamily[] = [
  ...FREE_FAMILIES,
  ...PRO_FAMILIES,
];

export const FAMILY_LABELS: Readonly<Record<ReadinessFamily, string>> = {
  vaccination: 'Vaccination & Health',
  esim: 'eSIM & Connectivity',
  cash: 'Cash & Currency',
  insurance: 'Insurance',
  packing: 'Packing Additions',
};

export interface ReadinessRule {
  /** Unique id: family-country slug, e.g. 'vaccination-th-hepab'. */
  id: string;
  family: ReadinessFamily;
  country: string;
  /** Short item title shown on the checklist card. */
  title: string;
  /** Longer note: what to check, where to look. Sample data only. */
  notes: string;
  /**
   * Source note: where this sample fact was modelled from.
   * NOT an official directive — sample data per standing rule.
   */
  sourceNote: string;
  /** ISO date this record was last reviewed. */
  checkedAt: string;
  /**
   * Optional season relevance: 'any' or a comma-separated list of
   * months (1–12) when the item is especially relevant. The generator
   * checks the trip's entry month against this list; 'any' always
   * matches.
   */
  season: string;
}

export const READINESS_STALE_AFTER_DAYS = 90;
export const READINESS_EXPIRED_AFTER_DAYS = 180;

export type ReadinessRuleStaleness = 'fresh' | 'stale' | 'expired';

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
  if (
    back.getUTCFullYear() !== y ||
    back.getUTCMonth() !== mo - 1 ||
    back.getUTCDate() !== d
  ) {
    return null;
  }
  return ms;
}

export function readinessRuleAgeDays(
  rule: ReadinessRule,
  todayISO: string,
): number {
  const from = dateMs(rule.checkedAt);
  const to = dateMs(todayISO);
  if (from === null || to === null) return Number.POSITIVE_INFINITY;
  return Math.floor((to - from) / DAY_MS);
}

export function readinessRuleStaleness(
  rule: ReadinessRule,
  todayISO: string,
): ReadinessRuleStaleness {
  const age = readinessRuleAgeDays(rule, todayISO);
  if (age > READINESS_EXPIRED_AFTER_DAYS) return 'expired';
  if (age > READINESS_STALE_AFTER_DAYS) return 'stale';
  return 'fresh';
}

/** Does the rule's season field match the month of the given ISO date? */
export function seasonMatches(rule: ReadinessRule, isoDate: string): boolean {
  if (!rule.season || rule.season === 'any') return true;
  const m = DATE_RE.exec(isoDate);
  if (!m) return true; // unparseable → include it
  const month = Number(m[2]);
  const months = rule.season
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => n >= 1 && n <= 12);
  if (months.length === 0) return true;
  return months.includes(month);
}

// ---------------------------------------------------------------------------
// Seed rules — all checkedAt 2026-11-28, sample data for this build.
// ---------------------------------------------------------------------------

export const READINESS_RULES: readonly ReadinessRule[] = [
  // ===== THAILAND =====
  // Vaccination
  {
    id: 'vax-th-hepab',
    family: 'vaccination',
    country: 'Thailand',
    title: 'Check Hepatitis A & B vaccination status',
    notes:
      'Hepatitis A and B vaccines are commonly recommended for travelers to Thailand. Check with a travel clinic.',
    sourceNote: 'Sample data modelled from CDC travel health notices.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'vax-th-typhoid',
    family: 'vaccination',
    country: 'Thailand',
    title: 'Consider Typhoid vaccination',
    notes:
      'Typhoid vaccination may be recommended if visiting rural areas or eating street food.',
    sourceNote: 'Sample data modelled from CDC travel health notices.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'vax-th-mosquito',
    family: 'vaccination',
    country: 'Thailand',
    title: 'Pack mosquito protection',
    notes:
      'Dengue is present year-round. Bring DEET-based repellent and consider long sleeves for evening.',
    sourceNote: 'Sample data modelled from WHO dengue situation updates.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  // eSIM
  {
    id: 'esim-th-sim',
    family: 'esim',
    country: 'Thailand',
    title: 'Arrange a Thailand eSIM or SIM',
    notes:
      'AIS, DTAC and TrueMove offer tourist eSIMs. Buy before departure or at the airport.',
    sourceNote: 'Sample data from carrier tourist plan pages.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  // Cash
  {
    id: 'cash-th-baht',
    family: 'cash',
    country: 'Thailand',
    title: 'Prepare Thai Baht (THB)',
    notes:
      'ATMs dispense THB with a 220 THB surcharge per withdrawal. Notify your bank of travel. Street vendors are cash-only.',
    sourceNote: 'Sample data from common travel finance advice.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  // Insurance
  {
    id: 'ins-th-cover',
    family: 'insurance',
    country: 'Thailand',
    title: 'Check travel insurance covers Thailand',
    notes:
      'Confirm medical evacuation, hospital cover, and adventure activity exclusions.',
    sourceNote: 'Sample data.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  // Packing
  {
    id: 'pack-th-temple',
    family: 'packing',
    country: 'Thailand',
    title: 'Pack temple-appropriate clothing',
    notes:
      'Shoulders and knees must be covered at Thai temples. A light scarf or long trousers work.',
    sourceNote: 'Sample data from Thai tourism authority guidance.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'pack-th-rain',
    family: 'packing',
    country: 'Thailand',
    title: 'Pack a compact umbrella (rainy season)',
    notes:
      'May through October is rainy season. A small umbrella or poncho saves the day.',
    sourceNote: 'Sample data.',
    checkedAt: '2026-11-28',
    season: '5,6,7,8,9,10',
  },

  // ===== CAMBODIA =====
  {
    id: 'vax-kh-hepab',
    family: 'vaccination',
    country: 'Cambodia',
    title: 'Check Hepatitis A & B vaccination status',
    notes:
      'Commonly recommended for Cambodia. Check with a travel clinic before departure.',
    sourceNote: 'Sample data modelled from CDC travel health notices.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'vax-kh-rabies',
    family: 'vaccination',
    country: 'Cambodia',
    title: 'Consider rabies pre-exposure vaccination',
    notes:
      'Rabies is present in Cambodia. Pre-exposure vaccination is recommended for extended stays or rural travel.',
    sourceNote: 'Sample data modelled from WHO rabies guidance.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'esim-kh-sim',
    family: 'esim',
    country: 'Cambodia',
    title: 'Arrange a Cambodia SIM or eSIM',
    notes:
      'Smart and Cellcard offer tourist SIMs at Phnom Penh and Siem Reap airports. eSIM coverage is growing.',
    sourceNote: 'Sample data from carrier pages.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'cash-kh-usd',
    family: 'cash',
    country: 'Cambodia',
    title: 'Bring US Dollars and small bills',
    notes:
      'USD is widely accepted alongside Cambodian Riel (KHR). Small bills (1s and 5s) are essential. ATMs dispense USD.',
    sourceNote: 'Sample data from common travel finance advice.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'ins-kh-cover',
    family: 'insurance',
    country: 'Cambodia',
    title: 'Check travel insurance covers Cambodia',
    notes:
      'Medical facilities outside Phnom Penh are limited. Confirm evacuation cover to Bangkok or Singapore.',
    sourceNote: 'Sample data.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'pack-kh-dust',
    family: 'packing',
    country: 'Cambodia',
    title: 'Pack a dust mask or buff for tuk-tuks',
    notes:
      'Roads can be dusty, especially outside Phnom Penh and Siem Reap.',
    sourceNote: 'Sample data.',
    checkedAt: '2026-11-28',
    season: 'any',
  },

  // ===== VIETNAM =====
  {
    id: 'vax-vn-hepab',
    family: 'vaccination',
    country: 'Vietnam',
    title: 'Check Hepatitis A & B vaccination status',
    notes:
      'Commonly recommended for Vietnam. Check with a travel clinic.',
    sourceNote: 'Sample data modelled from CDC travel health notices.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'vax-vn-typhoid',
    family: 'vaccination',
    country: 'Vietnam',
    title: 'Consider Typhoid vaccination',
    notes:
      'Recommended if visiting smaller towns or eating local food.',
    sourceNote: 'Sample data modelled from CDC travel health notices.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'esim-vn-sim',
    family: 'esim',
    country: 'Vietnam',
    title: 'Arrange a Vietnam eSIM or SIM',
    notes:
      'Viettel, Mobifone and Vinaphone offer tourist SIMs at airports. eSIM is available from Viettel.',
    sourceNote: 'Sample data from carrier tourist pages.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'cash-vn-dong',
    family: 'cash',
    country: 'Vietnam',
    title: 'Prepare Vietnamese Dong (VND)',
    notes:
      'Vietnam is cash-heavy. ATMs are common. Notify your bank; some ATMs limit withdrawals to 2–3 million VND.',
    sourceNote: 'Sample data from common travel finance advice.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'ins-vn-cover',
    family: 'insurance',
    country: 'Vietnam',
    title: 'Check travel insurance covers Vietnam',
    notes:
      'Confirm cover for motorbike use if you plan to ride. Many policies exclude it without a licence.',
    sourceNote: 'Sample data.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'pack-vn-helmet',
    family: 'packing',
    country: 'Vietnam',
    title: 'Consider a portable helmet liner',
    notes:
      'If you plan to ride motorbikes, rental helmets vary in condition. A liner improves hygiene.',
    sourceNote: 'Sample data.',
    checkedAt: '2026-11-28',
    season: 'any',
  },

  // ===== INDIA =====
  {
    id: 'vax-in-hepab',
    family: 'vaccination',
    country: 'India',
    title: 'Check Hepatitis A & B vaccination status',
    notes:
      'Strongly recommended for India. Consult a travel clinic well in advance.',
    sourceNote: 'Sample data modelled from CDC travel health notices.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'vax-in-typhoid',
    family: 'vaccination',
    country: 'India',
    title: 'Consider Typhoid vaccination',
    notes:
      'Typhoid is common in India. Vaccination recommended for most travelers.',
    sourceNote: 'Sample data modelled from CDC travel health notices.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'vax-in-malaria',
    family: 'vaccination',
    country: 'India',
    title: 'Check malaria prophylaxis need',
    notes:
      'Malaria risk varies by region and season. Consult a travel clinic for prophylaxis advice.',
    sourceNote: 'Sample data modelled from WHO malaria maps.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'esim-in-sim',
    family: 'esim',
    country: 'India',
    title: 'Arrange an India eSIM or SIM',
    notes:
      'Airtel and Jio offer tourist eSIMs. Indian SIM activation can take 24 hours; buy early.',
    sourceNote: 'Sample data from carrier pages.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'cash-in-rupee',
    family: 'cash',
    country: 'India',
    title: 'Prepare Indian Rupees (INR)',
    notes:
      'INR cannot be obtained outside India easily. Use ATMs on arrival. UPI payments are widespread in cities.',
    sourceNote: 'Sample data from common travel finance advice.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'ins-in-cover',
    family: 'insurance',
    country: 'India',
    title: 'Check travel insurance covers India',
    notes:
      'Confirm hospital cover and check adventure exclusions if trekking.',
    sourceNote: 'Sample data.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'pack-in-modest',
    family: 'packing',
    country: 'India',
    title: 'Pack modest clothing for temples',
    notes:
      'Shoulders and knees should be covered at religious sites. Remove shoes before entering.',
    sourceNote: 'Sample data.',
    checkedAt: '2026-11-28',
    season: 'any',
  },

  // ===== JAPAN =====
  {
    id: 'vax-jp-routine',
    family: 'vaccination',
    country: 'Japan',
    title: 'Confirm routine vaccinations are up to date',
    notes:
      'No special vaccinations are typically required for Japan. Ensure routine shots are current.',
    sourceNote: 'Sample data modelled from CDC travel health notices.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'esim-jp-sim',
    family: 'esim',
    country: 'Japan',
    title: 'Arrange a Japan eSIM or pocket Wi-Fi',
    notes:
      'IIJmio and Ubigi offer data-only eSIMs. Pocket Wi-Fi rental is available at airports.',
    sourceNote: 'Sample data from carrier pages.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'cash-jp-yen',
    family: 'cash',
    country: 'Japan',
    title: 'Prepare Japanese Yen (JPY)',
    notes:
      'Japan is still cash-heavy outside major cities. 7-Eleven ATMs accept foreign cards. IC cards (Suica/Pasmo) are convenient.',
    sourceNote: 'Sample data from common travel finance advice.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'ins-jp-cover',
    family: 'insurance',
    country: 'Japan',
    title: 'Check travel insurance covers Japan',
    notes:
      'Medical costs can be high. Confirm your policy covers Japan and any winter sports if applicable.',
    sourceNote: 'Sample data.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'pack-jp-winter',
    family: 'packing',
    country: 'Japan',
    title: 'Pack warm layers (winter)',
    notes:
      'December through February is cold in most of Japan. Pack thermal layers, gloves and a warm hat.',
    sourceNote: 'Sample data.',
    checkedAt: '2026-11-28',
    season: '1,2,11,12',
  },
  {
    id: 'pack-jp-indoor',
    family: 'packing',
    country: 'Japan',
    title: 'Pack slip-on shoes for temples and homes',
    notes:
      'Shoes are removed frequently in Japan. Easy on/off shoes save time.',
    sourceNote: 'Sample data.',
    checkedAt: '2026-11-28',
    season: 'any',
  },

  // ===== MEXICO =====
  {
    id: 'vax-mx-hepab',
    family: 'vaccination',
    country: 'Mexico',
    title: 'Check Hepatitis A & B vaccination status',
    notes:
      'Commonly recommended for Mexico. Check with a travel clinic.',
    sourceNote: 'Sample data modelled from CDC travel health notices.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'vax-mx-typhoid',
    family: 'vaccination',
    country: 'Mexico',
    title: 'Consider Typhoid vaccination',
    notes:
      'Recommended if visiting smaller towns or rural areas in Mexico.',
    sourceNote: 'Sample data modelled from CDC travel health notices.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'esim-mx-sim',
    family: 'esim',
    country: 'Mexico',
    title: 'Arrange a Mexico eSIM or SIM',
    notes:
      'Telcel has the widest coverage. eSIMs from Airalo and others work well. Buy before departure.',
    sourceNote: 'Sample data from carrier pages.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'cash-mx-peso',
    family: 'cash',
    country: 'Mexico',
    title: 'Prepare Mexican Pesos (MXN)',
    notes:
      'Pesos are preferred over USD outside tourist zones. Use ATMs inside banks for safety. Notify your bank.',
    sourceNote: 'Sample data from common travel finance advice.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'ins-mx-cover',
    family: 'insurance',
    country: 'Mexico',
    title: 'Check travel insurance covers Mexico',
    notes:
      'Confirm medical cover and check for adventure activity exclusions (cenote diving, etc.).',
    sourceNote: 'Sample data.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
  {
    id: 'pack-mx-reef',
    family: 'packing',
    country: 'Mexico',
    title: 'Pack reef-safe sunscreen',
    notes:
      'Chemical sunscreens are banned at cenotes and some beaches in Mexico. Bring biodegradable reef-safe sunscreen.',
    sourceNote: 'Sample data from Mexican environmental regulations.',
    checkedAt: '2026-11-28',
    season: 'any',
  },
];
