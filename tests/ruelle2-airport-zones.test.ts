import { describe, expect, it } from 'vitest';
import {
  localToUtc,
  offsetMinutesAt,
  utcToLocal,
  zoneFor,
} from '../src/core/tz';
import { parseTier1, type ParsedFlight } from '../src/parse/tier1';

// RUELLE-2 fix (Dec 3, 2026): YUL, HOR, PIX, and TER had no
// AIRPORT_ZONES entry, so every flight touching one stored null
// departureUtc / arrivalUtc (simulated traveler Danton Ruelle:
// TJ410 YUL to HOR, AR56 PIX to TER, TJ411 arrival at YUL).
//
// Airport identities, from the Ruelle case context:
//   YUL = Montréal–Trudeau, Canada      -> America/Toronto
//   HOR = Horta, Faial, Azores           -> Atlantic/Azores
//   PIX = Pico, Azores                   -> Atlantic/Azores
//   TER = Terceira (Lajes), Azores       -> Atlantic/Azores
//
// Every expected instant below is hard coded from the IANA rules
// for those zones, never computed with the code under test:
//   America/Toronto is on EDT (UTC-4) in May 2026 (DST from
//     Sun Mar 8, 2026) and EST (UTC-5) in January.
//   Atlantic/Azores is on daylight time (UTC+0) in May 2026 and
//     standard time (UTC-1) in January. The Ruelle case prints
//     UTC-1 for the Azores in May; the IANA derivation wins, per
//     the standing convention recorded in the Ruelle test header.
//   Europe/Lisbon (LIS, already mapped) is on WEST (UTC+1) in May.

function flights(text: string): ParsedFlight[] {
  return parseTier1(text).bookings.filter((b): b is ParsedFlight => b.kind === 'flight');
}

describe('RUELLE-2: the four missing airport codes resolve to their IANA zones', () => {
  it('maps each code to its zone', () => {
    expect(zoneFor('YUL')).toBe('America/Toronto');
    expect(zoneFor('HOR')).toBe('Atlantic/Azores');
    expect(zoneFor('PIX')).toBe('Atlantic/Azores');
    expect(zoneFor('TER')).toBe('Atlantic/Azores');
  });

  it('reports the IANA offsets in May and in January', () => {
    expect(offsetMinutesAt('YUL', '2026-05-05T12:00:00Z')).toBe(-240); // EDT
    expect(offsetMinutesAt('YUL', '2026-01-15T12:00:00Z')).toBe(-300); // EST
    expect(offsetMinutesAt('HOR', '2026-05-06T12:00:00Z')).toBe(0); // Azores DST
    expect(offsetMinutesAt('PIX', '2026-05-12T12:00:00Z')).toBe(0);
    expect(offsetMinutesAt('TER', '2026-05-14T12:00:00Z')).toBe(0);
    expect(offsetMinutesAt('HOR', '2026-01-15T12:00:00Z')).toBe(-60); // Azores standard
    expect(offsetMinutesAt('TER', '2026-01-15T12:00:00Z')).toBe(-60);
  });

  it('converts the Ruelle legs local times to the exact recorded instants', () => {
    // TJ410 departure: Tue May 5, 2026 20:50 in Montréal (EDT, UTC-4)
    // is 2026-05-06T00:50:00.000Z.
    expect(localToUtc('YUL', '2026-05-05', '8:50 PM')).toBe('2026-05-06T00:50:00.000Z');
    // TJ410 arrival: Wed May 6, 2026 06:30 in Horta (UTC+0) is
    // 2026-05-06T06:30:00.000Z.
    expect(localToUtc('HOR', '2026-05-06', '6:30 AM')).toBe('2026-05-06T06:30:00.000Z');
    // AR56: Tue May 12, 2026 11:15 Pico to 11:45 Terceira, both
    // UTC+0, so 2026-05-12T11:15:00.000Z and 2026-05-12T11:45:00.000Z.
    expect(localToUtc('PIX', '2026-05-12', '11:15 AM')).toBe('2026-05-12T11:15:00.000Z');
    expect(localToUtc('TER', '2026-05-12', '11:45 AM')).toBe('2026-05-12T11:45:00.000Z');
    // TJ822: Thu May 14, 2026 12:30 Terceira (UTC+0) is
    // 2026-05-14T12:30:00.000Z; 14:00 Lisbon (WEST, UTC+1) is
    // 2026-05-14T13:00:00.000Z.
    expect(localToUtc('TER', '2026-05-14', '12:30 PM')).toBe('2026-05-14T12:30:00.000Z');
    expect(localToUtc('LIS', '2026-05-14', '2:00 PM')).toBe('2026-05-14T13:00:00.000Z');
    // TJ411 arrival: Sat May 16, 2026 14:05 in Montréal (EDT, UTC-4)
    // is 2026-05-16T18:05:00.000Z, the Spec B IANA value.
    expect(localToUtc('YUL', '2026-05-16', 845)).toBe('2026-05-16T18:05:00.000Z');
  });

  it('round trips a Horta wall time through UTC', () => {
    const utc = localToUtc('HOR', '2026-05-06', '6:30 AM');
    const back = utcToLocal('HOR', utc!);
    expect(back?.zone).toBe('Atlantic/Azores');
    expect(back?.dateIso).toBe('2026-05-06');
    expect(back?.label).toBe('6:30 AM');
  });
});

const TJ410 = [
  'TerraJet booking confirmation',
  'Booking reference: TJPNR-HORTA-DR55',
  'TJ410 Montreal (YUL) to Horta (HOR)',
  'Tue, May 5, 2026 8:50 PM - 6:30 AM, Terminal 2',
].join('\n');

// The two short legs below carry padded flight numbers (AR560,
// ZZ990) because tier 1's confirmation line expects a three digit
// number; the Ruelle case's own AR-56 table paste reaches tier 1
// through the extended parser in the Ruelle test. Codes, dates,
// and clock times are the case's, unchanged.
const AR56 = [
  'Acoriana Regional booking confirmation',
  'Booking reference: AREG-DR-TER512',
  'AR560 Pico (PIX) to Terceira (TER)',
  'Tue, May 12, 2026 11:15 AM - 11:45 AM',
].join('\n');

const HOR_PIX = [
  'ZZ Airways booking confirmation',
  'Booking reference: HORPIX1',
  'ZZ990 Horta (HOR) to Pico (PIX)',
  'Sat, May 9, 2026 1:00 PM - 1:35 PM',
].join('\n');

const TJ822 = [
  'TerraJet booking confirmation',
  'Booking reference: TJPNR-LISB-DR82',
  'TJ822 Terceira (TER) to Lisbon (LIS)',
  'Thu, May 14, 2026 12:30 PM - 2:00 PM',
].join('\n');

// ---------------------------------------------------------------------------
// SOLVIK-4 (scope extension, same branch): TOS, IFJ, and UAK were
// also missing from AIRPORT_ZONES (simulated traveler Maren
// Solvik). Identities from the Solvik case context: TOS = Tromsø,
// Norway; IFJ = Ísafjörður, Iceland; UAK = Narsarsuaq, Greenland.
// The Solvik leg verified localToUtc('TOS', ...) and
// localToUtc('UAK', ...) return null on master. Expected instants
// hard coded from IANA rules: Europe/Oslo is CET (UTC+1) on
// Mar 14, 2026 (daylight time starts Mar 29) and CEST (UTC+2) in
// July; Atlantic/Reykjavik is UTC+0 year round; America/Nuuk is
// UTC-2 on Mar 21, 2026 (its daylight time had not yet started),
// which is how the Solvik ferry derivation lands: Ísafjörður
// Mar 20 22:00 local is 2026-03-20T22:00:00.000Z and Narsarsuaq
// Mar 21 14:00 local is 2026-03-21T16:00:00.000Z.
// ---------------------------------------------------------------------------

const SW2174 = [
  'SkyWay booking confirmation',
  'Booking reference: SWVKR-77A3M',
  'SW2174 Tromso (TOS) to Keflavik (KEF)',
  'Sat, Mar 14, 2026 6:40 AM - 7:15 AM',
].join('\n');

describe('SOLVIK-4: Tromsø, Ísafjörður, and Narsarsuaq resolve to their IANA zones', () => {
  it('maps each code to its zone', () => {
    expect(zoneFor('TOS')).toBe('Europe/Oslo');
    expect(zoneFor('IFJ')).toBe('Atlantic/Reykjavik');
    expect(zoneFor('UAK')).toBe('America/Nuuk');
  });

  it('converts the Solvik legs local times to the exact derived instants', () => {
    // SW2174 departure: Sat Mar 14, 2026 06:40 in Tromsø (CET,
    // UTC+1) is 2026-03-14T05:40:00.000Z, the Solvik Spec A value.
    expect(localToUtc('TOS', '2026-03-14', 400)).toBe('2026-03-14T05:40:00.000Z');
    // Oslo daylight saving: CEST (UTC+2) in July.
    expect(offsetMinutesAt('TOS', '2026-07-15T12:00:00Z')).toBe(120);
    expect(offsetMinutesAt('TOS', '2026-03-14T12:00:00Z')).toBe(60);
    // Ferry departure: Fri Mar 20, 2026 22:00 in Ísafjörður
    // (UTC+0) is 2026-03-20T22:00:00.000Z.
    expect(localToUtc('IFJ', '2026-03-20', '10:00 PM')).toBe('2026-03-20T22:00:00.000Z');
    expect(offsetMinutesAt('IFJ', '2026-07-15T12:00:00Z')).toBe(0);
    // Ferry arrival: Sat Mar 21, 2026 14:00 in Narsarsuaq
    // (UTC-2) is 2026-03-21T16:00:00.000Z.
    expect(localToUtc('UAK', '2026-03-21', '2:00 PM')).toBe('2026-03-21T16:00:00.000Z');
    expect(offsetMinutesAt('UAK', '2026-03-21T12:00:00Z')).toBe(-120);
    // The charter departure the Solvik leg probed as null:
    // Wed Mar 25, 2026 11:00 in Narsarsuaq (UTC-2) is
    // 2026-03-25T13:00:00.000Z.
    expect(localToUtc('UAK', '2026-03-25', 660)).toBe('2026-03-25T13:00:00.000Z');
  });

  it('SW2174 TOS to KEF carries both instants through tier 1', () => {
    const found = flights(SW2174);
    expect(found).toHaveLength(1);
    expect(found[0].dateIso).toBe('2026-03-14');
    expect(found[0].departureUtc).toBe('2026-03-14T05:40:00.000Z');
    expect(found[0].arrivalUtc).toBe('2026-03-14T07:15:00.000Z');
  });
});

// ---------------------------------------------------------------------------
// Nabeshima zones (second extension, same branch): TBU and TVU
// were also missing from AIRPORT_ZONES (simulated traveler Yuki
// Nabeshima, defects D3, D5, D7). Identities from the Nabeshima
// case context: TBU = Tongatapu (Nukuʻalofa), Tonga; TVU = Matei,
// Taveuni, Fiji. Expected instants hard coded from IANA rules:
// Pacific/Tongatapu is UTC+13 year round; Pacific/Fiji is UTC+12
// in June 2026 (daylight time is a summer only shift there).
// FS119 departure: Sat Jun 13, 2026 10:00 in Tongatapu is
// 2026-06-12T21:00:00.000Z (the Nabeshima Spec value). FS342
// arrival: Wed Jun 3, 2026 14:20 in Matei is
// 2026-06-03T02:20:00.000Z. PB263 arrival: Mon Jun 8, 2026 17:50
// in Tongatapu is 2026-06-08T04:50:00.000Z.
// ---------------------------------------------------------------------------

const FS342 = [
  'Fiji Sun booking confirmation',
  'Booking reference: FSDOM-342-YUKI',
  'FS342 Nadi (NAN) to Matei (TVU)',
  'Wed, Jun 3, 2026 1:00 PM - 2:20 PM',
].join('\n');

const FS119 = [
  'Fiji Sun booking confirmation',
  'Booking reference: FSDOM-119-YUKI',
  'FS119 Tongatapu (TBU) to Nadi (NAN)',
  'Sat, Jun 13, 2026 10:00 AM - 11:30 AM',
].join('\n');

describe('Nabeshima zones: Tongatapu and Matei resolve to their IANA zones', () => {
  it('maps each code to its zone', () => {
    expect(zoneFor('TBU')).toBe('Pacific/Tongatapu');
    expect(zoneFor('TVU')).toBe('Pacific/Fiji');
  });

  it('converts the Nabeshima legs local times to the exact derived instants', () => {
    expect(localToUtc('TBU', '2026-06-13', 600)).toBe('2026-06-12T21:00:00.000Z');
    expect(localToUtc('TVU', '2026-06-03', 860)).toBe('2026-06-03T02:20:00.000Z');
    expect(localToUtc('TBU', '2026-06-08', 1070)).toBe('2026-06-08T04:50:00.000Z');
    expect(offsetMinutesAt('TBU', '2026-01-15T12:00:00Z')).toBe(780); // UTC+13 year round
    expect(offsetMinutesAt('TVU', '2026-06-03T12:00:00Z')).toBe(720); // UTC+12 in June
  });

  it('FS342 NAN to TVU carries both instants through tier 1', () => {
    const found = flights(FS342);
    expect(found).toHaveLength(1);
    expect(found[0].dateIso).toBe('2026-06-03');
    expect(found[0].departureUtc).toBe('2026-06-03T01:00:00.000Z');
    expect(found[0].arrivalUtc).toBe('2026-06-03T02:20:00.000Z');
  });

  it('FS119 TBU to NAN carries both instants through tier 1', () => {
    const found = flights(FS119);
    expect(found).toHaveLength(1);
    expect(found[0].dateIso).toBe('2026-06-13');
    expect(found[0].departureUtc).toBe('2026-06-12T21:00:00.000Z');
    expect(found[0].arrivalUtc).toBe('2026-06-12T23:30:00.000Z');
  });
});

describe('RUELLE-2: tier 1 produces non-null, exact UTC instants for the Ruelle legs', () => {
  it('TJ410 YUL to HOR carries both instants and the next day arrival date', () => {
    const found = flights(TJ410);
    expect(found).toHaveLength(1);
    expect(found[0].dateIso).toBe('2026-05-05');
    expect(found[0].arriveDateIso).toBe('2026-05-06');
    expect(found[0].departureUtc).toBe('2026-05-06T00:50:00.000Z');
    expect(found[0].arrivalUtc).toBe('2026-05-06T06:30:00.000Z');
  });

  it('AR56 PIX to TER carries both instants on the same day', () => {
    const found = flights(AR56);
    expect(found).toHaveLength(1);
    expect(found[0].dateIso).toBe('2026-05-12');
    expect(found[0].arriveDateIso).toBe('2026-05-12');
    expect(found[0].departureUtc).toBe('2026-05-12T11:15:00.000Z');
    expect(found[0].arrivalUtc).toBe('2026-05-12T11:45:00.000Z');
  });

  it('a HOR to PIX leg carries both instants', () => {
    const found = flights(HOR_PIX);
    expect(found).toHaveLength(1);
    expect(found[0].departureUtc).toBe('2026-05-09T13:00:00.000Z');
    expect(found[0].arrivalUtc).toBe('2026-05-09T13:35:00.000Z');
  });

  it('TJ822 TER to LIS carries the IANA derived instants from the Ruelle report', () => {
    const found = flights(TJ822);
    expect(found).toHaveLength(1);
    expect(found[0].dateIso).toBe('2026-05-14');
    expect(found[0].departureUtc).toBe('2026-05-14T12:30:00.000Z');
    expect(found[0].arrivalUtc).toBe('2026-05-14T13:00:00.000Z');
  });
});
