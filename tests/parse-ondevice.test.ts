import { describe, expect, it } from 'vitest';
import { TieredParseService, parseWithOnDeviceModel } from '../src/services/parse';
import type { OnDeviceAvailability, OnDeviceModel } from '../src/services/ondevice-ai';
import { chunkBookingText, parseModelReply } from '../src/services/ondevice-ai';
import { verifyModelBookings } from '../src/parse/model-grounding';
import { ONDEVICE_CASES } from '../src/dev/ondevice-cases';

// Tier 2 wiring: the on device model runs only on a tier 1 miss, only
// when it reports available, and its candidates reach the review queue
// only after grounding against the pasted text. A fake model stands in
// for the phone's model; the real bridge is exercised on device by the
// scoring harness (tools/ondevice-score).
//
// The texts are round 2 corpus emails (src/dev/ondevice-cases.ts) that
// tier 1 on this tree reads nothing from, verified by the probe behind
// this file: maren-1 and maren-3 both parse to zero tier 1 bookings.
//
// That stopped being true when the round 2 parser fixes landed: tier 1
// now reads every corpus email, maren-1 and maren-3 included. The
// wiring tests below therefore use two synthetic prose notes that
// print every grounded value in forms tier 1 still reads nothing from
// (verified by the same probe on the merged tree): the flight note
// uses h separated times and no route table, the stay note is a plain
// greeting letter with no stay labels.
//
// The round 3 parser fixes taught tier 1 the h separated times, so
// the flight note's date now prints as a slash date, "12/05/2027":
// grounding counts both readings of an ambiguous numeric date as
// printed, while tier 1 drops a genuinely ambiguous token rather
// than guessing, so the note stays a tier 1 miss with every
// grounded value still in it. Verified by the same probe,
// Nov 30, 2026.

const MISS_FLIGHT_TEXT = [
  'Nordhavn Air reminder.',
  '',
  'Booking reference K9L2QP.',
  'Service NH 402, 12/05/2027.',
  'Wheels up 14h25 at Oslo Gardermoen (OSL); touchdown 15h10 at Vágar Airport (FAE). Terminal D.',
].join('\n');

const MISS_STAY_TEXT = [
  'A short note from your hosts in Tórshavn.',
  '',
  'Dear Maren, we are looking forward to welcoming you at Guesthouse Undir Kletti. Your room is held from 2027-05-12 until 2027-05-15, three nights in all. Your reference with us is 88412-FO. Breakfast is in the blue room from seven.',
].join('\n');

const TIER1_HIT = [
  'SkyAndes booking confirmation',
  'Booking reference: TESTB2',
  'SA771 Lima (LIM) to Cusco (CUZ)',
  'Sat, Jan 2, 2027 7:50 PM - 9:10 PM',
  'Total paid USD 155.49',
].join('\n');

function caseText(id: string): string {
  const found = ONDEVICE_CASES.find((c) => c.id === id);
  if (!found) throw new Error(`case ${id} missing`);
  return found.text;
}

// What a good model should extract from the flight note: every value
// is printed in it (flight number as "NH 402", the date as the
// ambiguous "12/05/2027" tier 1 will not guess at).
const GROUNDED_FLIGHT = {
  kind: 'flight',
  carrier: 'NH',
  carrierName: 'Nordhavn Air',
  flightNumber: 'NH402',
  fromCode: 'OSL',
  toCode: 'FAE',
  fromCity: 'Oslo Gardermoen',
  toCity: 'Vágar Airport',
  dateIso: '2027-05-12',
  departMin: 865,
  arriveMin: 910,
  arriveDateIso: '2027-05-12',
  terminal: 'D',
  reference: 'K9L2QP',
  departureUtc: null,
  arrivalUtc: null,
};

// Same shape, but this flight appears nowhere in the flight note.
const HALLUCINATED_FLIGHT = {
  ...GROUNDED_FLIGHT,
  carrier: 'BA',
  carrierName: 'British Airways',
  flightNumber: 'BA249',
  fromCode: 'LHR',
  toCode: 'JFK',
  fromCity: 'London',
  toCity: 'New York',
};

// The stay note's guesthouse stay, all values printed in it.
const GROUNDED_STAY = {
  kind: 'hotel',
  propertyName: 'Guesthouse Undir Kletti',
  provider: 'Hotel',
  checkInDate: '2027-05-12',
  checkOutDate: '2027-05-15',
  nights: 3,
  reference: '88412-FO',
  roomType: '',
};

class FakeModel implements OnDeviceModel {
  extractCalls: string[] = [];
  availabilityCalls = 0;

  constructor(
    private readonly status: OnDeviceAvailability,
    private readonly candidates: unknown[] = [],
    private readonly fail: boolean = false,
  ) {}

  async availability(): Promise<OnDeviceAvailability> {
    this.availabilityCalls += 1;
    return this.status;
  }

  async prepareDownload(): Promise<OnDeviceAvailability> {
    return this.status;
  }

  async extractCandidates(text: string): Promise<unknown[]> {
    this.extractCalls.push(text);
    if (this.fail) throw new Error('model exploded');
    return this.candidates;
  }

  async extractDisruptionCandidates(): Promise<unknown[]> {
    return [];
  }
}

describe('tier 2 on device parse wiring', () => {
  it('never consults the model when tier 1 succeeds', async () => {
    const model = new FakeModel('available', [GROUNDED_FLIGHT]);
    const service = new TieredParseService({ cloudFunctions: null, onDevice: model });
    const outcome = await service.parse(TIER1_HIT);
    expect(outcome.tierUsed).toBe(1);
    expect(model.availabilityCalls).toBe(0);
    expect(model.extractCalls).toHaveLength(0);
  });

  it('queues grounded model bookings as tier 2 on a tier 1 miss', async () => {
    const model = new FakeModel('available', [GROUNDED_FLIGHT]);
    const service = new TieredParseService({ cloudFunctions: null, onDevice: model });
    const outcome = await service.parse(MISS_FLIGHT_TEXT);
    expect(model.extractCalls).toHaveLength(1);
    expect(outcome.tierUsed).toBe(2);
    expect(outcome.bookings).toHaveLength(1);
    const booking = outcome.bookings[0];
    expect(booking.kind).toBe('flight');
    if (booking.kind === 'flight') {
      expect(booking.flightNumber).toBe('NH402');
      // IANA derivation: Oslo in May is UTC+2 and Vágar is UTC+1
      // (Atlantic/Faroe, added by the round 2 fix for defect R2-3), so
      // both instants resolve: 14:25 local out, 15:10 local in.
      expect(booking.departureUtc).toBe('2027-05-12T12:25:00.000Z');
      expect(booking.arrivalUtc).toBe('2027-05-12T14:10:00.000Z');
    }
  });

  it('queues a grounded stay from the model', async () => {
    const model = new FakeModel('available', [GROUNDED_STAY]);
    const service = new TieredParseService({ cloudFunctions: null, onDevice: model });
    const outcome = await service.parse(MISS_STAY_TEXT);
    expect(outcome.tierUsed).toBe(2);
    expect(outcome.bookings).toHaveLength(1);
    expect(outcome.bookings[0].kind).toBe('hotel');
  });

  it('rejects a hallucinated flight the text does not support', async () => {
    const model = new FakeModel('available', [HALLUCINATED_FLIGHT]);
    const service = new TieredParseService({ cloudFunctions: null, onDevice: model });
    const outcome = await service.parse(MISS_FLIGHT_TEXT);
    expect(outcome.tierUsed).toBe('none');
    expect(outcome.bookings).toEqual([]);
    expect(outcome.notes).toEqual(['No bookings could be read from that text.']);
  });

  it('rejects a stay whose nights contradict its dates', async () => {
    const model = new FakeModel('available', [{ ...GROUNDED_STAY, nights: 5 }]);
    const service = new TieredParseService({ cloudFunctions: null, onDevice: model });
    const outcome = await service.parse(MISS_STAY_TEXT);
    expect(outcome.tierUsed).toBe('none');
    expect(outcome.bookings).toEqual([]);
  });

  it('drops only the ungrounded candidate and keeps the grounded one', async () => {
    const model = new FakeModel('available', [HALLUCINATED_FLIGHT, GROUNDED_FLIGHT]);
    const service = new TieredParseService({ cloudFunctions: null, onDevice: model });
    const outcome = await service.parse(MISS_FLIGHT_TEXT);
    expect(outcome.tierUsed).toBe(2);
    expect(outcome.bookings).toHaveLength(1);
  });

  it('is byte identical to the stub era when the model is unavailable', async () => {
    const text = MISS_FLIGHT_TEXT;
    const withModel = new TieredParseService({
      cloudFunctions: null,
      onDevice: new FakeModel('unavailable', [GROUNDED_FLIGHT]),
    });
    const withoutModel = new TieredParseService({ cloudFunctions: null, onDevice: null });
    const a = await withModel.parse(text);
    const b = await withoutModel.parse(text);
    expect(a).toEqual(b);
    expect(a.tierUsed).toBe('none');
  });

  it('treats a downloadable model as unavailable during a parse', async () => {
    const model = new FakeModel('downloadable', [GROUNDED_FLIGHT]);
    const service = new TieredParseService({ cloudFunctions: null, onDevice: model });
    const outcome = await service.parse(MISS_FLIGHT_TEXT);
    expect(outcome.tierUsed).toBe('none');
    expect(model.extractCalls).toHaveLength(0);
  });

  it('falls back cleanly when the model throws', async () => {
    const model = new FakeModel('available', [], true);
    const service = new TieredParseService({ cloudFunctions: null, onDevice: model });
    const outcome = await service.parse(MISS_FLIGHT_TEXT);
    expect(outcome.tierUsed).toBe('none');
    expect(outcome.bookings).toEqual([]);
  });

  it('parseWithOnDeviceModel returns null for a disabled tier', async () => {
    expect(await parseWithOnDeviceModel(MISS_FLIGHT_TEXT, null)).toBeNull();
  });
});

describe('model reply parsing and chunking', () => {
  it('reads a fenced JSON reply', () => {
    const reply = 'Here you go:\n```json\n{"bookings": [{"kind": "flight"}]}\n```';
    expect(parseModelReply(reply)).toEqual([{ kind: 'flight' }]);
  });

  it('returns nothing for prose with no JSON', () => {
    expect(parseModelReply('I could not find any bookings.')).toEqual([]);
  });

  it('chunks long text on paragraph boundaries under the cap', () => {
    const paragraph = 'x'.repeat(900);
    const text = [paragraph, paragraph, paragraph, paragraph, paragraph].join('\n\n');
    const chunks = chunkBookingText(text, 2000);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(2000);
    expect(chunks.join('\n\n')).toBe(text);
  });
});

describe('verifyModelBookings', () => {
  it('rejects a candidate with an extra key', () => {
    const bad = { ...GROUNDED_FLIGHT, gate: 'A4' };
    expect(verifyModelBookings([bad], caseText('maren-1'))).toEqual([]);
  });

  it('rejects a flight whose date is not printed', () => {
    const bad = { ...GROUNDED_FLIGHT, dateIso: '2027-06-12', arriveDateIso: '2027-06-12' };
    expect(verifyModelBookings([bad], caseText('maren-1'))).toEqual([]);
  });

  it('dedupes the same flight returned twice', () => {
    const out = verifyModelBookings([GROUNDED_FLIGHT, GROUNDED_FLIGHT], caseText('maren-1'));
    expect(out).toHaveLength(1);
  });

  // fix/grounding-arrival-date-rewrite: an explicitly supplied same day
  // arrival date is not rewritten to the next day. A transpacific
  // eastbound flight (e.g. Tokyo 18:00 to Honolulu 08:30 same calendar
  // day) where the arrival date is grounded in the text keeps its same
  // day date; the old code would have moved it a day later
  // unconditionally.
  it('preserves an explicitly supplied same day arrival date with earlier clock time', () => {
    // A synthetic text that prints the date 2027-07-10, both times, both
    // airport codes, the flight number, and the city names, so every
    // grounding check passes. The arrival clock time (08:30, minute 510)
    // is earlier than the departure (18:00, minute 1080) on the same
    // grounded date — a legitimate cross zone same day arrival.
    const text = [
      'Pacific Express itinerary.',
      '',
      'Booking reference XPAC01.',
      'Flight PX 88, 2027-07-10.',
      'Departs 18:00 Tokyo Narita (NRT); arrives 08:30 Honolulu (HNL).',
    ].join('\n');

    const candidate = {
      kind: 'flight',
      carrier: 'PX',
      carrierName: 'Pacific Express',
      flightNumber: 'PX88',
      fromCode: 'NRT',
      toCode: 'HNL',
      fromCity: 'Tokyo Narita',
      toCity: 'Honolulu',
      dateIso: '2027-07-10',
      departMin: 1080, // 18:00
      arriveMin: 510, // 08:30
      arriveDateIso: '2027-07-10',
      terminal: '',
      reference: 'XPAC01',
      departureUtc: null,
      arrivalUtc: null,
    };

    const result = verifyModelBookings([candidate], text);
    expect(result).toHaveLength(1);
    const flight = result[0]!;
    if (flight.kind === 'flight') {
      // The arrival date must stay as supplied, not be rewritten to 2027-07-11.
      expect(flight.arriveDateIso).toBe('2027-07-10');
    }
  });

  it('attributes each stay in a two provider paste to its own confirmation', () => {
    const stayA = {
      kind: 'hotel',
      propertyName: 'Alpha Dunes Hotel',
      provider: 'Expedia',
      checkInDate: '2027-08-10',
      checkOutDate: '2027-08-12',
      nights: 2,
      reference: 'EXPA100',
      roomType: '',
    };
    const stayB = {
      kind: 'hotel',
      propertyName: 'Beta Palms Resort',
      provider: 'Booking.com',
      checkInDate: '2027-08-12',
      checkOutDate: '2027-08-14',
      nights: 2,
      reference: 'BKGB200',
      roomType: '',
    };
    const expediaFirst = [
      'Expedia confirmation',
      'Property: Alpha Dunes Hotel',
      'Check in 2027-08-10, check out 2027-08-12, 2 nights. Reference: EXPA100.',
      '',
      'Booking.com confirmation',
      'Property: Beta Palms Resort',
      'Check in 2027-08-12, check out 2027-08-14, 2 nights. Reference: BKGB200.',
    ].join('\n');
    const out = verifyModelBookings([stayA, stayB], expediaFirst);
    expect(out).toHaveLength(2);
    const byName = new Map(
      out.map((b) => (b.kind === 'hotel' ? [b.propertyName, b.provider] : ['', ''])),
    );
    expect(byName.get('Alpha Dunes Hotel')).toBe('Expedia');
    expect(byName.get('Beta Palms Resort')).toBe('Booking.com');

    const bookingFirst = [
      'Booking.com confirmation',
      'Property: Beta Palms Resort',
      'Check in 2027-08-12, check out 2027-08-14, 2 nights. Reference: BKGB200.',
      '',
      'Expedia confirmation',
      'Property: Alpha Dunes Hotel',
      'Check in 2027-08-10, check out 2027-08-12, 2 nights. Reference: EXPA100.',
    ].join('\n');
    const swapped = verifyModelBookings([stayB, stayA], bookingFirst);
    expect(swapped).toHaveLength(2);
    const byNameSwapped = new Map(
      swapped.map((b) => (b.kind === 'hotel' ? [b.propertyName, b.provider] : ['', ''])),
    );
    expect(byNameSwapped.get('Alpha Dunes Hotel')).toBe('Expedia');
    expect(byNameSwapped.get('Beta Palms Resort')).toBe('Booking.com');
  });

  // The normal same day arrival (later clock time) is unaffected by the
  // rewrite fix. Note the echoed-default case cannot be constructed
  // here: when arriveDateIso equals dateIso, grounding alone cannot
  // distinguish "explicitly supplied" from "echoed", because the
  // departure date is itself grounded; the derived UTC chronology
  // check decides those candidates instead.
  it('the normal same day arrival (later clock time) still verifies', () => {
    const result = verifyModelBookings([GROUNDED_FLIGHT], MISS_FLIGHT_TEXT);
    expect(result).toHaveLength(1);
    if (result[0]!.kind === 'flight') {
      expect(result[0]!.arriveDateIso).toBe('2027-05-12');
    }
  });
});
