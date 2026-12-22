// Delay and cancellation compensation eligibility. Pure. No I/O.
//
// Rules and their sources:
//
// EU Regulation 261/2004 (EU261):
//   Cash compensation for arrival delay of 3 hours or more:
//     Under 1,500 km: EUR 250
//     1,500 to 3,500 km: EUR 400
//     Over 3,500 km: EUR 600 (halved to EUR 300 when a reroute arrives
//       within the regulation's window; stated as a note, not computed)
//   Applies to: flights departing from the EU, or flights arriving in
//   the EU on an EU carrier.
//   Source: Regulation (EC) No 261/2004 of the European Parliament.
//
// UK261 (UK retained version of EU261):
//   Same bands, in GBP:
//     Under 1,500 km: GBP 220
//     1,500 to 3,500 km: GBP 350
//     Over 3,500 km: GBP 520
//   Applies to: flights departing from the UK, or flights arriving in
//   the UK on a UK carrier.
//   Source: The Air Passenger Rights and Air Travel Organisers'
//   Licensing (Amendment) (EU Exit) Regulations 2019.
//
// United States:
//   No cash compensation for delays. Refunds for cancellations and
//   significant changes are the US Department of Transportation rule
//   (14 CFR Part 260, effective Oct 2024).
//   Source: US DOT Automatic Refund Rule, 14 CFR Part 260.
//
// Anywhere else or facts missing: no claim, no figure.
//
// Delay input: the delay is recorded by the traveler as arrivalDelayMinutes
// on the booking's notes field (a plain number stored as a string in
// item.notes following the pattern "delay:NNN" where NNN is minutes).
// A cancellation is recorded as "cancelled" in the same field.
// The choice to use item.notes rather than a new BookingDetails field
// avoids a type change to a shared record; the notes field is already
// per-item and free-form.

import { flightDistanceKm } from './carbon';
import { checkinLinkFor } from '../data/checkin-links';

// ---------------------------------------------------------------------------
// Region data: which airports are in the EU and UK.
// ---------------------------------------------------------------------------

const EU_COUNTRIES = new Set([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR',
  'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL',
  'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
  // EEA countries (Norway, Iceland, Switzerland are covered by EU261
  // through EEA and bilateral agreements)
  'NO', 'IS', 'CH',
]);

const UK_COUNTRY = 'GB';

// Airport code to ISO 3166-1 alpha-2 country code (covering codes
// the app knows). Built from general knowledge; settlement verifies.
const AIRPORT_COUNTRY: Readonly<Record<string, string>> = {
  // US
  PHX: 'US', DEN: 'US', JFK: 'US', EWR: 'US', LGA: 'US', ATL: 'US',
  ORD: 'US', DFW: 'US', LAX: 'US', SFO: 'US', SEA: 'US', HNL: 'US',
  // UK
  LHR: 'GB', LGW: 'GB', STN: 'GB', LTN: 'GB', LCY: 'GB', EDI: 'GB',
  KOI: 'GB', MAN: 'GB', BHX: 'GB', GLA: 'GB',
  // France
  CDG: 'FR', ORY: 'FR', NCE: 'FR',
  // Portugal
  LIS: 'PT', OPO: 'PT', FAO: 'PT',
  // Spain
  MAD: 'ES', BCN: 'ES', PMI: 'ES', AGP: 'ES',
  // Italy
  FCO: 'IT', CIA: 'IT', MXP: 'IT', VCE: 'IT', NAP: 'IT',
  // Greece
  ATH: 'GR', SKG: 'GR',
  // Netherlands
  AMS: 'NL',
  // Belgium
  BRU: 'BE',
  // Switzerland
  ZRH: 'CH', GVA: 'CH',
  // Austria
  VIE: 'AT',
  // Czech
  PRG: 'CZ',
  // Poland
  WAW: 'PL', KRK: 'PL',
  // Hungary
  BUD: 'HU',
  // Scandinavia
  CPH: 'DK', ARN: 'SE', OSL: 'NO', HEL: 'FI', TOS: 'NO',
  // Iceland
  KEF: 'IS', RKV: 'IS', IFJ: 'IS',
  // Ireland
  DUB: 'IE',
  // Germany
  FRA: 'DE', MUC: 'DE', BER: 'DE', HAM: 'DE',
  // Turkey
  IST: 'TR', SAW: 'TR',
  // India
  BLR: 'IN', IXE: 'IN', DEL: 'IN', BOM: 'IN', MAA: 'IN',
  COK: 'IN', AGX: 'IN', IXL: 'IN',
  // Thailand
  BKK: 'TH',
  // Cambodia
  SAI: 'KH',
  // Vietnam
  SGN: 'VN', HAN: 'VN',
  // Singapore
  SIN: 'SG',
  // Malaysia
  KUL: 'MY',
  // Indonesia
  DPS: 'ID',
  // Taiwan
  TPE: 'TW',
  // Hong Kong
  HKG: 'HK',
  // Japan
  NRT: 'JP', HND: 'JP',
  // South Korea
  ICN: 'KR',
  // UAE
  DXB: 'AE',
  // Australia
  SYD: 'AU', MEL: 'AU', CBR: 'AU', BNE: 'AU', PER: 'AU', ADL: 'AU',
  // New Zealand
  AKL: 'NZ', WLG: 'NZ', CHC: 'NZ', CHT: 'NZ',
  // Pacific
  NAN: 'FJ', PPT: 'PF', APW: 'WS', NOU: 'NC', GUM: 'GU',
  TBU: 'TO', TVU: 'FJ',
  // Greenland
  CNP: 'GL', OBY: 'GL', KUS: 'GL', GOH: 'GL', UAK: 'GL',
  // Faroe Islands (Denmark)
  FAE: 'DK', KLK: 'DK', MYK: 'DK',
  // Central Asia
  ALA: 'KZ', SCO: 'KZ', TAS: 'UZ', NCU: 'UZ',
  // Africa
  ACC: 'GH', TMS: 'ST', PCP: 'ST',
  // Canada
  YUL: 'CA',
  // Azores (Portugal)
  HOR: 'PT', PIX: 'PT', TER: 'PT',
};

function airportCountry(code: string): string | null {
  return AIRPORT_COUNTRY[code.trim().toUpperCase()] ?? null;
}

function isEU(countryCode: string | null): boolean {
  return countryCode !== null && EU_COUNTRIES.has(countryCode);
}

function isUK(countryCode: string | null): boolean {
  return countryCode === UK_COUNTRY;
}

function isUS(countryCode: string | null): boolean {
  return countryCode === 'US';
}

// Carrier home region: the two letter IATA carrier code to its home
// country ISO code, for the EU/UK carrier test on arriving flights.
// Only carriers the app's checkin-links table already knows, plus a
// few more major ones. Settlement verifies.
const CARRIER_COUNTRY: Readonly<Record<string, string>> = {
  // US
  AA: 'US', DL: 'US', UA: 'US', WN: 'US', B6: 'US', AS: 'US', NK: 'US', F9: 'US',
  // UK
  BA: 'GB', U2: 'GB',
  // France
  AF: 'FR',
  // Netherlands
  KL: 'NL',
  // Germany
  LH: 'DE',
  // Spain
  IB: 'ES', VY: 'ES',
  // Italy
  AZ: 'IT',
  // Scandinavia
  SK: 'SE', // SAS registered in Sweden
  AY: 'FI',
  // Portugal
  TP: 'PT',
  // Ireland
  FR: 'IE', // Ryanair
  // Switzerland
  LX: 'CH',
  // Austria
  OS: 'AT',
  // Turkey
  TK: 'TR',
  // Hungary
  W6: 'HU',
  // Singapore
  SQ: 'SG',
  // Hong Kong
  CX: 'HK',
  // Japan
  NH: 'JP', JL: 'JP',
  // UAE
  EK: 'AE', EY: 'AE',
  // Qatar
  QR: 'QA',
  // Thailand
  TG: 'TH',
  // Malaysia
  MH: 'MY',
  // Australia
  QF: 'AU',
  // New Zealand
  NZ: 'NZ',
  // Canada
  AC: 'CA', WS: 'CA',
};

function carrierCountry(carrierCode: string | undefined | null): string | null {
  if (!carrierCode) return null;
  return CARRIER_COUNTRY[carrierCode.trim().toUpperCase()] ?? null;
}

// ---------------------------------------------------------------------------
// Delay parsing from item notes
// ---------------------------------------------------------------------------

export function parseDelayMinutes(notes: string): number | null {
  const m = /\bdelay:(\d+)\b/i.exec(notes);
  if (!m) return null;
  const mins = Number(m[1]);
  return Number.isFinite(mins) && mins >= 0 ? mins : null;
}

export function parseCancellation(notes: string): boolean {
  return /\bcancelled\b/i.test(notes);
}

// ---------------------------------------------------------------------------
// Token writing helpers (F1B: delay entry form)
//
// These are the ONLY writers of the delay:NNN and cancelled tokens.
// A token write or removal touches the token itself and at most one
// adjacent space (the space a write appended, or the space that
// separated the token from the text before it), so every other
// character of the notes text is preserved byte for byte, and adding
// then removing a token returns the original notes text exactly.
// ---------------------------------------------------------------------------

/** Remove every match of `re` from `notes`, each with one adjacent space. */
function removeTokenOccurrences(notes: string, re: RegExp): string {
  const g = new RegExp(re.source, 'gi');
  const matches: { index: number; length: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = g.exec(notes)) !== null) matches.push({ index: m.index, length: m[0].length });
  let out = notes;
  // Work from the last match backwards so earlier indices stay valid.
  for (let i = matches.length - 1; i >= 0; i--) {
    const { index, length } = matches[i];
    let start = index;
    let end = index + length;
    if (start > 0 && out[start - 1] === ' ') start -= 1;
    else if (end < out.length && out[end] === ' ') end += 1;
    out = out.slice(0, start) + out.slice(end);
  }
  return out;
}

/**
 * Return a copy of `notes` carrying exactly one delay:NNN token with
 * value `minutes`, or no token when `minutes` is null or 0. An existing
 * token is replaced where it sits; a new one is appended at the end.
 */
export function withDelayMinutes(notes: string, minutes: number | null): string {
  const re = /\bdelay:\d+\b/i;
  if (minutes === null || minutes <= 0) {
    return removeTokenOccurrences(notes, re);
  }
  const token = 'delay:' + String(minutes);
  const match = re.exec(notes);
  if (!match) {
    return notes.length === 0 ? token : notes + ' ' + token;
  }
  // Replace the first token in place, then drop any hand typed repeats
  // so the result carries exactly one token.
  const replaced =
    notes.slice(0, match.index) + token + notes.slice(match.index + match[0].length);
  const rest = replaced.slice(match.index + token.length);
  return replaced.slice(0, match.index + token.length) + removeTokenOccurrences(rest, re);
}

/**
 * Return a copy of `notes` with the standalone word "cancelled" present
 * exactly once (when `cancelled` is true) or absent (when false).
 */
export function withCancellation(notes: string, cancelled: boolean): string {
  const re = /\bcancelled\b/i;
  if (!cancelled) {
    return removeTokenOccurrences(notes, re);
  }
  const match = re.exec(notes);
  if (!match) {
    return notes.length === 0 ? 'cancelled' : notes + ' cancelled';
  }
  // Keep the first occurrence where it sits; drop any hand typed repeats.
  const head = notes.slice(0, match.index + match[0].length);
  const rest = notes.slice(match.index + match[0].length);
  return head + removeTokenOccurrences(rest, re);
}

// ---------------------------------------------------------------------------
// Eligibility result
// ---------------------------------------------------------------------------

export type CompensationRule = 'EU261' | 'UK261' | 'US-DOT-refund';

export interface CompensationResult {
  rule: CompensationRule;
  /** The compensation amount, or null for US (no cash compensation). */
  amount: number | null;
  /** The currency of the amount. */
  currency: string | null;
  /** A plain description of the result. */
  description: string;
  /** Distance band used. */
  distanceKm: number;
  /** Whether this is a cancellation case. */
  isCancellation: boolean;
  /** A note about claiming. */
  claimNote: string;
  /** Airline link when available. */
  airlineLink: string | null;
}

function eu261Band(distanceKm: number): { amount: number; band: string } {
  if (distanceKm < 1500) return { amount: 250, band: 'under 1,500 km' };
  if (distanceKm <= 3500) return { amount: 400, band: '1,500 to 3,500 km' };
  return { amount: 600, band: 'over 3,500 km' };
}

function uk261Band(distanceKm: number): { amount: number; band: string } {
  if (distanceKm < 1500) return { amount: 220, band: 'under 1,500 km' };
  if (distanceKm <= 3500) return { amount: 350, band: '1,500 to 3,500 km' };
  return { amount: 520, band: 'over 3,500 km' };
}

/**
 * Compute compensation eligibility for one flight.
 */
export function compensationEligibility(
  fromCode: string,
  toCode: string,
  carrierCode: string | undefined | null,
  delayMinutes: number | null,
  isCancellation: boolean,
): CompensationResult | null {
  if (delayMinutes === null && !isCancellation) return null;

  const fromCountry = airportCountry(fromCode);
  const toCountry = airportCountry(toCode);
  if (!fromCountry && !toCountry) return null;

  const dist = flightDistanceKm(fromCode, toCode);
  if (dist === null) return null;

  const carrierHome = carrierCountry(carrierCode);
  const airlineLink = checkinLinkFor(carrierCode)?.url ?? null;

  // US domestic
  if (isUS(fromCountry) && isUS(toCountry)) {
    return {
      rule: 'US-DOT-refund',
      amount: null,
      currency: null,
      description: 'US flights have no cash compensation for delays. For cancellations and significant changes, airlines must offer a refund under US Department of Transportation rules.',
      distanceKm: dist,
      isCancellation: isCancellation,
      claimNote: 'Contact the airline to request a refund if your flight was cancelled or significantly changed.',
      airlineLink,
    };
  }

  // EU261: departing EU or arriving EU on an EU carrier
  const departingEU = isEU(fromCountry);
  const arrivingEU = isEU(toCountry);
  const euCarrier = isEU(carrierHome);

  if (departingEU || (arrivingEU && euCarrier)) {
    if (!isCancellation && (delayMinutes === null || delayMinutes < 180)) return null;
    const band = eu261Band(dist);
    const cancNote = isCancellation
      ? 'This was a cancellation. The airline\'s notice timing can change the answer. If the airline told you about the cancellation more than 14 days before departure, compensation may not apply.'
      : '';
    return {
      rule: 'EU261',
      amount: band.amount,
      currency: 'EUR',
      description: 'Under EU Regulation 261/2004, you may be eligible for ' + band.amount + ' EUR (' + band.band + ').' + (dist > 3500 ? ' For flights over 3,500 km, compensation may be halved to 300 EUR if you were rerouted and arrived within 4 hours of the original time.' : ''),
      distanceKm: dist,
      isCancellation,
      claimNote: (cancNote ? cancNote + ' ' : '') + 'Contact the airline to make your claim.' + (airlineLink ? '' : ''),
      airlineLink,
    };
  }

  // UK261: departing UK or arriving UK on a UK carrier
  const departingUK = isUK(fromCountry);
  const arrivingUK = isUK(toCountry);
  const ukCarrier = isUK(carrierHome);

  if (departingUK || (arrivingUK && ukCarrier)) {
    if (!isCancellation && (delayMinutes === null || delayMinutes < 180)) return null;
    const band = uk261Band(dist);
    const cancNote = isCancellation
      ? 'This was a cancellation. The airline\'s notice timing can change the answer. If the airline told you about the cancellation more than 14 days before departure, compensation may not apply.'
      : '';
    return {
      rule: 'UK261',
      amount: band.amount,
      currency: 'GBP',
      description: 'Under UK passenger rights rules, you may be eligible for ' + band.amount + ' GBP (' + band.band + ').' + (dist > 3500 ? ' For flights over 3,500 km, compensation may be halved if you were rerouted and arrived within 4 hours of the original time.' : ''),
      distanceKm: dist,
      isCancellation,
      claimNote: (cancNote ? cancNote + ' ' : '') + 'Contact the airline to make your claim.',
      airlineLink,
    };
  }

  // No applicable rule
  return null;
}

/**
 * Read delay/cancellation from an item's notes and compute eligibility.
 */
export function compensationForItem(item: {
  id: string;
  notes: string;
  booking?: {
    fromCode?: string;
    toCode?: string;
    carrier?: string;
  } | null;
}): CompensationResult | null {
  if (!item.booking?.fromCode || !item.booking?.toCode) return null;
  const delay = parseDelayMinutes(item.notes);
  const cancelled = parseCancellation(item.notes);
  if (delay === null && !cancelled) return null;
  return compensationEligibility(
    item.booking.fromCode,
    item.booking.toCode,
    item.booking.carrier,
    cancelled ? 999 : delay, // cancellation treated as delay beyond top threshold
    cancelled,
  );
}
