// Daylight-saving-correct airport time conversion using Intl and IANA zone
// names. It adds no dependencies and bundles no tz database, because the
// runtime's ICU data supplies the rules.
//
// INTEGRATION (tier1.ts, mechanical):
// (1) Add `import { localToUtc } from '../core/tz';`. Remove `localToUtcIso`
// from the '../core/time' import list. Leave the other names in that list.
// (2) In parseFlights, delete the two lines that declare `fromOffset` and
// `toOffset`.
// (3) Replace the `departureUtc:` and `arrivalUtc:` property values with
// `departureUtc: localToUtc(fromCode, dateIso, departMin),` and
// `arrivalUtc: localToUtc(toCode, arriveDateIso, arriveMin),`. Both values
// keep the type string | null. The function returns null for an unknown
// airport, just as the old undefined-offset path did, and its output has the
// same toISOString() format.
// (4) The old static offset table in tier1 was deleted in pass 3
// (slice 26): nothing read it, and keeping it exported invited a
// future import to revive its DST-blind values. Record the change
// in BUILDLOG.md.
// (5) From now on, every new airport code goes into AIRPORT_ZONES below.
//
// Ambiguous local times follow the Temporal "compatible" rule. A time that
// falls in a spring-forward gap moves forward by the gap length. A time that
// occurs twice in a fall-back overlap resolves to the earlier instant.

import { isoDate, labelToMinutes, minutesToLabel } from './time';
import { getErrorLog } from '../services/error-log';

// Every airport code the parser knows, mapped to its IANA zone.
export const AIRPORT_ZONES: Record<string, string> = {
  PHX: 'America/Phoenix', // Arizona: no daylight saving
  DEN: 'America/Denver',
  JFK: 'America/New_York',
  EWR: 'America/New_York',
  LGA: 'America/New_York',
  ATL: 'America/New_York',
  ORD: 'America/Chicago',
  DFW: 'America/Chicago',
  LAX: 'America/Los_Angeles',
  SFO: 'America/Los_Angeles',
  SEA: 'America/Los_Angeles',
  LHR: 'Europe/London',
  LGW: 'Europe/London',
  STN: 'Europe/London',
  LTN: 'Europe/London',
  LCY: 'Europe/London',
  EDI: 'Europe/London',
  KOI: 'Europe/London', // Kirkwall, Orkney
  MAN: 'Europe/London',
  BHX: 'Europe/London',
  GLA: 'Europe/London',
  CDG: 'Europe/Paris',
  ORY: 'Europe/Paris',
  NCE: 'Europe/Paris',
  // Portugal: Lisbon was missing until the thin input audit (Nov 29,
  // 2026) showed a parsed LHR to LIS flight losing its arrival instant
  // because the code had no zone. The catalog's European destinations
  // and the major hubs their trips route through are covered below.
  LIS: 'Europe/Lisbon',
  OPO: 'Europe/Lisbon',
  FAO: 'Europe/Lisbon',
  MAD: 'Europe/Madrid',
  BCN: 'Europe/Madrid',
  PMI: 'Europe/Madrid',
  AGP: 'Europe/Madrid',
  FCO: 'Europe/Rome',
  CIA: 'Europe/Rome',
  MXP: 'Europe/Rome',
  VCE: 'Europe/Rome',
  NAP: 'Europe/Rome',
  ATH: 'Europe/Athens',
  SKG: 'Europe/Athens',
  AMS: 'Europe/Amsterdam',
  BRU: 'Europe/Brussels',
  ZRH: 'Europe/Zurich',
  GVA: 'Europe/Zurich',
  VIE: 'Europe/Vienna',
  PRG: 'Europe/Prague',
  WAW: 'Europe/Warsaw',
  KRK: 'Europe/Warsaw',
  BUD: 'Europe/Budapest',
  CPH: 'Europe/Copenhagen',
  ARN: 'Europe/Stockholm',
  OSL: 'Europe/Oslo',
  HEL: 'Europe/Helsinki',
  KEF: 'Atlantic/Reykjavik',
  DUB: 'Europe/Dublin',
  FRA: 'Europe/Berlin',
  MUC: 'Europe/Berlin',
  BER: 'Europe/Berlin',
  HAM: 'Europe/Berlin',
  IST: 'Europe/Istanbul',
  SAW: 'Europe/Istanbul',
  BLR: 'Asia/Kolkata',
  IXE: 'Asia/Kolkata',
  DEL: 'Asia/Kolkata',
  BOM: 'Asia/Kolkata',
  MAA: 'Asia/Kolkata',
  BKK: 'Asia/Bangkok',
  SAI: 'Asia/Phnom_Penh', // Siem Reap-Angkor, Cambodia
  SGN: 'Asia/Ho_Chi_Minh',
  HAN: 'Asia/Ho_Chi_Minh',
  TPE: 'Asia/Taipei',
  SIN: 'Asia/Singapore',
  HKG: 'Asia/Hong_Kong',
  KUL: 'Asia/Kuala_Lumpur',
  DPS: 'Asia/Makassar', // Bali, WITA UTC+8
  NRT: 'Asia/Tokyo',
  HND: 'Asia/Tokyo',
  ICN: 'Asia/Seoul',
  // Auckland was missing until the hostile tz matrix (Nov 29, 2026)
  // flew a date line crossing from it: with no zone, tier 1 lost the
  // departure instant and derived the arrival date from the clock
  // heuristic, landing a Los Angeles arrival a day late.
  AKL: 'Pacific/Auckland',
  // The rest of Oceania and the Pacific was missing until the
  // tz-suite cross review (Nov 29, 2026) proved the same defect class
  // the AKL entry above records: with no airport zone and no
  // CITY_ZONES mitigation, tier 1 silently derived arrival instants a
  // full day wrong (Melbourne to Los Angeles a day late, Honolulu to
  // Tokyo a day early). Sydney also rendered as a bare city string on
  // the ticket pass, because flightTimeLabel resolves by airport code
  // only. Australia's eastern airports share Sydney time (AEST/AEDT,
  // daylight saving observed); Brisbane stays on AEST year round,
  // Perth on AWST, and Adelaide on ACST/ACDT.
  SYD: 'Australia/Sydney',
  MEL: 'Australia/Sydney',
  CBR: 'Australia/Sydney',
  BNE: 'Australia/Brisbane',
  PER: 'Australia/Perth',
  ADL: 'Australia/Adelaide',
  // Wellington and Christchurch share Auckland's zone and rules.
  WLG: 'Pacific/Auckland',
  CHC: 'Pacific/Auckland',
  // The Chatham Islands sit 45 minutes ahead of mainland New
  // Zealand (CHAST, UTC+12:45): no fixed offset table entry could
  // ever represent the three quarter hour step, only the IANA zone
  // can (simulated traveler test, Nov 30, 2026).
  CHT: 'Pacific/Chatham',
  // The Pacific island hubs and Honolulu, added with the Australian
  // codes above for the same reason (Nov 29, 2026): each is a
  // plausible paste in a Pacific crossing itinerary, and each sat
  // east or west of the date line with no zone at all.
  NAN: 'Pacific/Fiji', // Nadi, Fiji
  PPT: 'Pacific/Tahiti', // Papeete, Tahiti
  APW: 'Pacific/Apia', // Apia, Samoa
  HNL: 'Pacific/Honolulu', // Hawaii: no daylight saving
  NOU: 'Pacific/Noumea', // Noumea, New Caledonia
  GUM: 'Pacific/Guam', // Guam, Chamorro time
  // The Faroe Islands, East Greenland, and Central Asian codes were
  // missing until the round 2 simulated travelers (Nov 30, 2026)
  // flew them: every leg touching an unmapped code stored a null
  // instant and lost its ticket arrival rendering and leave by math.
  // CNP and OBY take America/Scoresbysund, the IANA zone, following
  // this file's standing convention that the zone database, never a
  // printed offset label, supplies the offset. The round 2
  // confirmation for CNP prints UTC+0, but IANA puts Scoresbysund
  // at UTC-1 in May 2027, so instants for those two codes land one
  // hour later than the printed label implies; the local dates and
  // times are unaffected. The choice is recorded here and in the
  // round 2 fix report rather than made silently.
  FAE: 'Atlantic/Faroe', // Vágar, Faroe Islands
  KLK: 'Atlantic/Faroe', // Klaksvík heliport
  MYK: 'Atlantic/Faroe', // Mykines heliport
  CNP: 'America/Scoresbysund', // Nerlerit Inaat (Constable Pynt)
  OBY: 'America/Scoresbysund', // Ittoqqortoormiit heliport
  ALA: 'Asia/Almaty', // Almaty, Kazakhstan (unified UTC+5)
  SCO: 'Asia/Aqtau', // Aktau, Kazakhstan
  TAS: 'Asia/Tashkent', // Tashkent, Uzbekistan
  NCU: 'Asia/Samarkand', // Nukus, Uzbekistan
  // The round 3 simulated travelers (Nov 30, 2026) flew a second
  // ring of lesser traveled codes with no zone: RKV, KUS, COK,
  // AGX, IXL, GOH, ACC, TMS, PCP. A rescued leg touching one
  // landed with null instants (proven in a stored booking: an
  // IXL arrival stored no instant though it shares its departure's
  // zone). KUS (Kulusuk) takes America/Nuuk: East Greenland's
  // Tasiilaq coast keeps Nuuk's clock (UTC-2 standard, UTC-1 in
  // summer), which is also what its confirmation prints.
  RKV: 'Atlantic/Reykjavik', // Reykjavík Domestic, Iceland
  KUS: 'America/Nuuk', // Kulusuk, East Greenland
  GOH: 'America/Nuuk', // Nuuk, Greenland
  COK: 'Asia/Kolkata', // Kochi, India
  AGX: 'Asia/Kolkata', // Agatti, Lakshadweep, India
  IXL: 'Asia/Kolkata', // Leh, Ladakh, India
  ACC: 'Africa/Accra', // Accra, Ghana
  TMS: 'Africa/Sao_Tome', // São Tomé
  PCP: 'Africa/Sao_Tome', // Príncipe
  // The Ruelle simulated traveler (Dec 3, 2026) flew Montréal and
  // three Azores codes with no zone: YUL, HOR, PIX, TER. Every leg
  // touching one stored null departure and arrival instants
  // (defect RUELLE-2). Montréal keeps Toronto's clock (EST/EDT);
  // Horta, Pico, and Terceira are all Azores ports on Atlantic/
  // Azores (UTC-1 standard, UTC+0 in daylight time).
  YUL: 'America/Toronto', // Montréal–Trudeau, Canada
  HOR: 'Atlantic/Azores', // Horta, Faial, Azores
  PIX: 'Atlantic/Azores', // Pico, Azores
  TER: 'Atlantic/Azores', // Terceira (Lajes), Azores
  // The Solvik simulated traveler (Dec 3, 2026) flew Tromsø,
  // Ísafjörður, and Narsarsuaq with no zone: TOS, IFJ, UAK
  // (defect SOLVIK-4). Legs touching TOS or UAK stored null
  // instants, verified directly against localToUtc. Tromsø keeps
  // Oslo's clock (CET/CEST); Ísafjörður keeps Reykjavík's (UTC+0
  // year round); Narsarsuaq keeps Nuuk's clock (UTC-2 standard,
  // UTC-1 in daylight time).
  TOS: 'Europe/Oslo', // Tromsø, Norway
  IFJ: 'Atlantic/Reykjavik', // Ísafjörður, Iceland
  UAK: 'America/Nuuk', // Narsarsuaq, Greenland
  // The Nabeshima simulated traveler (Dec 3, 2026) flew
  // Tongatapu and Matei with no zone: TBU, TVU (defects D3, D5,
  // D7 on that leg). FS342's arrival at TVU, PB263's arrival at
  // TBU, and FS119's departure from TBU all stored null instants.
  // Tongatapu keeps Pacific/Tongatapu (UTC+13 year round);
  // Matei, on Taveuni, keeps Fiji's clock (Pacific/Fiji, UTC+12
  // in June), the same zone NAN already carries.
  TBU: 'Pacific/Tongatapu', // Tongatapu (Nukuʻalofa), Tonga
  TVU: 'Pacific/Fiji', // Matei, Taveuni, Fiji
};
const DAY_MS = 86400000;
export function zoneFor(airportCode: string): string | null {
  return AIRPORT_ZONES[airportCode.trim().toUpperCase()] ?? null;
}
const formatters = new Map<string, Intl.DateTimeFormat>();
function formatterFor(zone: string): Intl.DateTimeFormat {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(zone, f);
  }
  return f;
}
interface WallParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}
function wallParts(zone: string, epochMs: number): WallParts {
  const p = Object.fromEntries(
    formatterFor(zone)
      .formatToParts(new Date(epochMs))
      .map((x) => [x.type, Number(x.value)]),
  ) as Record<string, number>;
  const hour = p.hour === 24 ? 0 : p.hour;
  return {
    year: p.year,
    month: p.month,
    day: p.day,
    hour,
    minute: p.minute,
    second: p.second,
  };
}
// Zone offset east of UTC, in ms, at a given instant.
function offsetMs(zone: string, epochMs: number): number {
  const whole = Math.floor(epochMs / 1000) * 1000;
  const p = wallParts(zone, whole);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - whole;
}
function toEpoch(instant: string | number | Date): number {
  if (instant instanceof Date) return instant.getTime();
  if (typeof instant === 'number') return instant;
  return Date.parse(instant);
}
// Offset in minutes east of UTC for an airport at an instant.
export function offsetMinutesAt(
  airportCode: string,
  instant: string | number | Date,
): number | null {
  const zone = zoneFor(airportCode);
  const epoch = toEpoch(instant);
  if (!zone || !Number.isFinite(epoch)) return null;
  return Math.round(offsetMs(zone, epoch) / 60000);
}
// IANA zones for the place catalog's cities (src/data/places.ts). The
// parser's fallback for an airport code AIRPORT_ZONES does not know:
// the flight's own city name resolves to a catalog destination, and
// that destination's zone computes the instant instead of nulling it
// (thin input audit, Nov 29, 2026: an unmapped arrival code silently
// cost the flight its Arrives row). Keys are the catalog's city names.
export const CITY_ZONES: Record<string, string> = {
  Amsterdam: 'Europe/Amsterdam',
  Athens: 'Europe/Athens',
  Bangkok: 'Asia/Bangkok',
  Barcelona: 'Europe/Madrid',
  Berlin: 'Europe/Berlin',
  'Buenos Aires': 'America/Argentina/Buenos_Aires',
  Cairo: 'Africa/Cairo',
  'Cape Town': 'Africa/Johannesburg',
  'Hong Kong': 'Asia/Hong_Kong',
  Istanbul: 'Europe/Istanbul',
  Kyoto: 'Asia/Tokyo',
  Lisbon: 'Europe/Lisbon',
  London: 'Europe/London',
  Marrakech: 'Africa/Casablanca',
  'Mexico City': 'America/Mexico_City',
  Mumbai: 'Asia/Kolkata',
  'New York City': 'America/New_York',
  Paris: 'Europe/Paris',
  Reykjavik: 'Atlantic/Reykjavik',
  'Rio de Janeiro': 'America/Sao_Paulo',
  Rome: 'Europe/Rome',
  'San Francisco': 'America/Los_Angeles',
  Seoul: 'Asia/Seoul',
  Singapore: 'Asia/Singapore',
  Sydney: 'Australia/Sydney',
  Tokyo: 'Asia/Tokyo',
  // Ground transport endpoints (ferries, coaches, hires) resolve
  // their instants through these city zones, so the smaller places
  // such legs actually serve belong here too (simulated traveler
  // test, Nov 30, 2026).
  Madrid: 'Europe/Madrid',
  Toledo: 'Europe/Madrid',
  Kirkwall: 'Europe/London',
  'North Ronaldsay': 'Europe/London',
  'Chatham Islands': 'Pacific/Chatham',
  Waitangi: 'Pacific/Chatham',
  // The round 2 ground legs (ferry, snowmobile, transfers) end in
  // the same lesser traveled places as the flights above, so their
  // towns belong here too (Nov 30, 2026).
  'Vágar': 'Atlantic/Faroe',
  'Tórshavn': 'Atlantic/Faroe',
  'Klaksvík': 'Atlantic/Faroe',
  Mykines: 'Atlantic/Faroe',
  'Sørvágur': 'Atlantic/Faroe',
  'Nerlerit Inaat': 'America/Scoresbysund',
  'Constable Pynt': 'America/Scoresbysund',
  Ittoqqortoormiit: 'America/Scoresbysund',
  Almaty: 'Asia/Almaty',
  Aktau: 'Asia/Aqtau',
  Tashkent: 'Asia/Tashkent',
  Nukus: 'Asia/Samarkand',
  Beyneu: 'Asia/Aqtau',
  Kungrad: 'Asia/Samarkand',
  Moynaq: 'Asia/Samarkand',
  // The round 3 ground legs (Greenland ferries, São Tomé
  // transfers) end in the same lesser traveled places as the new
  // airport codes above (Nov 30, 2026).
  Nuuk: 'America/Nuuk',
  Maniitsoq: 'America/Nuuk',
  Kulusuk: 'America/Nuuk',
  Gamlarætt: 'Atlantic/Faroe',
  'Skúvoy': 'Atlantic/Faroe',
  Sandur: 'Atlantic/Faroe',
  Accra: 'Africa/Accra',
  'São Tomé': 'Africa/Sao_Tome',
  'Príncipe': 'Africa/Sao_Tome',
  'Santo António': 'Africa/Sao_Tome',
  Leh: 'Asia/Kolkata',
  Kochi: 'Asia/Kolkata',
  Agatti: 'Asia/Kolkata',
  Padum: 'Asia/Kolkata',
  // The table paste ferry endpoints (Fix C, Dec 3, 2026): the
  // Ísafjörður to Narsarsuaq sailing names its ports as places,
  // not airport codes, so the towns carry the same zones their
  // codes do above (IFJ keeps Reykjavík's clock, UAK keeps
  // Nuuk's).
  'Ísafjörður': 'Atlantic/Reykjavik',
  Narsarsuaq: 'America/Nuuk',
};
export function zoneForCity(cityName: string): string | null {
  const key = cityName.trim().toLowerCase();
  if (!key) return null;
  for (const name of Object.keys(CITY_ZONES)) {
    if (name.toLowerCase() === key) return CITY_ZONES[name];
  }
  return null;
}
// Airport local date (yyyy-mm-dd) plus local time as a UTC ISO instant.
// The local time can be given as minutes after local midnight (values past
// 1440 are allowed) or as a label such as "9:40 AM" or "21:40".
// Returns null for an unknown airport or malformed input.
export function localToUtc(
  airportCode: string,
  localDate: string,
  localTime: number | string,
): string | null {
  const zone = zoneFor(airportCode);
  if (!zone) return null;
  return localToUtcInZone(zone, localDate, localTime);
}
// The same conversion named by IANA zone instead of airport code: the
// fallback path for an unmapped code, through the catalog city's zone.
export function localToUtcForCity(
  cityName: string,
  localDate: string,
  localTime: number | string,
): string | null {
  const zone = zoneForCity(cityName);
  if (!zone) return null;
  return localToUtcInZone(zone, localDate, localTime);
}
// Mirrors the try/catch + validity guard of utcToLocalInZone.
export function localToUtcInZone(
  zone: string,
  localDate: string,
  localTime: number | string,
): string | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDate.trim());
  if (!dm) return null;
  const y = parseInt(dm[1], 10);
  const mo = parseInt(dm[2], 10);
  const d = parseInt(dm[3], 10);
  const midnight = Date.UTC(y, mo - 1, d);
  if (new Date(midnight).getUTCMonth() !== mo - 1 || new Date(midnight).getUTCDate() !== d) return null;
  const minutes = typeof localTime === 'number' ? localTime : labelToMinutes(localTime);
  if (minutes === null || !Number.isFinite(minutes)) return null;
  try {
    const wall = midnight + Math.round(minutes) * 60000;
    const before = offsetMs(zone, wall - DAY_MS);
    const after = offsetMs(zone, wall + DAY_MS);
    const valid: number[] = [];
    for (const off of before === after ? [before] : [before, after]) {
      const t = wall - off;
      if (offsetMs(zone, t) === off) valid.push(t);
    }
    // There are two valid candidates in an overlap, so take the earlier one.
    // There are none in a gap, so use the pre-transition offset, which shifts
    // the time forward.
    const t = valid.length > 0 ? Math.min(...valid) : wall - before;
    const result = new Date(t);
    if (!Number.isFinite(result.getTime())) return null;
    return result.toISOString();
  } catch (err) {
    // No conversion is invented for a zone the runtime cannot read,
    // but the failure still leaves its reason in the error log.
    getErrorLog().record('error', err, 'tz localToUtcInZone');
    return null;
  }
}
export interface AirportLocalTime {
  zone: string;
  dateIso: string; // local yyyy-mm-dd
  minutes: number; // minutes after local midnight
  label: string; // "9:40 AM"
  offsetMin: number; // minutes east of UTC at that instant
}

/**
 * The device's own IANA zone, as the runtime reports it
 * (Intl resolved options). This is the only device zone source the
 * app has: there is no home zone setting anywhere in the app, and
 * no stored zone value. Null when the runtime names none. Callers
 * that need determinism (tests, previews) pass a zone explicitly
 * instead of reading this.
 */
export function deviceZone(): string | null {
  try {
    const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
    return typeof zone === 'string' && zone.trim() !== '' ? zone : null;
  } catch {
    return null;
  }
}

// A UTC instant shown as airport local time, for display.
export function utcToLocal(
  airportCode: string,
  instant: string | number | Date,
): AirportLocalTime | null {
  const zone = zoneFor(airportCode);
  return zone ? utcToLocalInZone(zone, instant) : null;
}
// The same conversion named by catalog city instead of airport code:
// the display side of the parser's CITY_ZONES fallback, for a flight
// whose airport code AIRPORT_ZONES does not know.
export function utcToLocalForCity(
  cityName: string,
  instant: string | number | Date,
): AirportLocalTime | null {
  const zone = zoneForCity(cityName);
  return zone ? utcToLocalInZone(zone, instant) : null;
}
/**
 * An offsetless stored datetime read as wall time, exactly as written:
 * the convention booking cutoffs are stored under (core/jit.ts reads
 * them as local wall time on their own date). No instant conversion
 * happens here, so the reading is the same whatever zone the device
 * sits in; the zone argument only names whose wall time it is, for
 * the label. Null when the string carries no readable date and clock.
 */
export function wallTimeInZone(
  zone: string,
  atISO: string,
): { zone: string; dateIso: string; minutes: number; label: string } | null {
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/.exec((atISO ?? '').trim());
  if (!m) return null;
  const minutes = Number(m[2]) * 60 + Number(m[3]);
  return { zone, dateIso: m[1], minutes, label: minutesToLabel(minutes) };
}

export function utcToLocalInZone(
  zone: string,
  instant: string | number | Date,
): AirportLocalTime | null {
  const epoch = toEpoch(instant);
  if (!Number.isFinite(epoch)) return null;
  let p: WallParts;
  try {
    p = wallParts(zone, epoch);
  } catch (err) {
    // Not an IANA zone the runtime knows: no conversion is invented,
    // but the failure still leaves its reason in the error log.
    getErrorLog().record('error', err, 'tz utcToLocalInZone');
    return null;
  }
  const minutes = p.hour * 60 + p.minute;
  return {
    zone,
    dateIso: isoDate(p.year, p.month, p.day),
    minutes,
    label: minutesToLabel(minutes),
    offsetMin: Math.round(offsetMs(zone, epoch) / 60000),
  };
}
