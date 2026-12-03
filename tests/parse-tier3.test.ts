import { describe, expect, it } from 'vitest';
import { TieredParseService } from '../src/services/parse';
import type { ParseFunctionTransport } from '../src/services/parse';

// Tier 3 wiring: the cloud parse (parse-document edge function) runs only
// when tier 1 found nothing, the device is online, and a functions
// transport is configured. Its results land in the same ParseOutcome the
// review queue consumes; every failure falls back to the plain miss.

const TIER1_HIT = [
  'SkyAndes booking confirmation',
  'Booking reference: TESTB2',
  'SA771 Lima (LIM) to Cusco (CUZ)',
  'Sat, Jan 2, 2027 7:50 PM - 9:10 PM',
  'Total paid USD 155.49',
].join('\n');

// Nothing tier 1 can read: no flight numbers, no check in or out lines.
const TIER1_MISS =
  'Thank you for your message. We look forward to seeing you soon. Spring in Lisbon is lovely this year.';

const CLOUD_FLIGHT = {
  kind: 'flight',
  carrier: 'SQ',
  carrierName: 'Singapore Airlines',
  flightNumber: 'SQ321',
  fromCode: 'LHR',
  toCode: 'SIN',
  fromCity: 'London',
  toCity: 'Singapore',
  dateIso: '2027-03-10',
  departMin: 600,
  arriveMin: 700,
  arriveDateIso: '2027-03-11',
  terminal: '3',
  reference: 'CLOUD1',
  departureUtc: null,
  arrivalUtc: null,
};

class FakeTransport implements ParseFunctionTransport {
  calls: { functionName: string; body: { text: string } }[] = [];

  constructor(
    private readonly respond: () => Promise<{ data: unknown; error: unknown }>,
  ) {}

  async invoke(
    functionName: string,
    options: { body: { text: string } },
  ): Promise<{ data: unknown; error: unknown }> {
    this.calls.push({ functionName, body: options.body });
    return this.respond();
  }
}

function hitTransport(): FakeTransport {
  return new FakeTransport(async () => ({
    data: { ok: true, tier: 3, bookings: [CLOUD_FLIGHT], notes: ['Verified against the text.'] },
    error: null,
  }));
}

describe('tier 3 cloud parse wiring', () => {
  it('never calls tier 3 when tier 1 succeeds', async () => {
    const fake = hitTransport();
    const service = new TieredParseService({ cloudFunctions: fake });
    const outcome = await service.parse(TIER1_HIT);
    expect(outcome.tierUsed).toBe(1);
    expect(outcome.bookings.length).toBeGreaterThan(0);
    expect(fake.calls).toHaveLength(0);
  });

  it('calls tier 3 once on a tier 1 miss and queues its bookings for review', async () => {
    const fake = hitTransport();
    const service = new TieredParseService({ cloudFunctions: fake });
    const outcome = await service.parse(TIER1_MISS);
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0].functionName).toBe('parse-document');
    expect(fake.calls[0].body).toEqual({ text: TIER1_MISS });
    expect(outcome.tierUsed).toBe(3);
    expect(outcome.bookings).toHaveLength(1);
    expect(outcome.bookings[0].kind).toBe('flight');
    if (outcome.bookings[0].kind === 'flight') {
      expect(outcome.bookings[0].flightNumber).toBe('SQ321');
    }
    expect(outcome.notes).toContain('Verified against the text.');
  });

  it('falls back cleanly when the function reports not_configured', async () => {
    const fake = new FakeTransport(async () => ({
      data: {
        ok: false,
        tier: 3,
        miss: 'not_configured',
        detail: 'The cloud parser is not configured.',
        notes: [],
      },
      error: null,
    }));
    const service = new TieredParseService({ cloudFunctions: fake });
    const outcome = await service.parse(TIER1_MISS);
    expect(fake.calls).toHaveLength(1);
    expect(outcome.tierUsed).toBe('none');
    expect(outcome.bookings).toEqual([]);
  });

  it('falls back cleanly on a transport error', async () => {
    const fake = new FakeTransport(async () => ({
      data: null,
      error: new Error('FunctionsFetchError'),
    }));
    const service = new TieredParseService({ cloudFunctions: fake });
    const outcome = await service.parse(TIER1_MISS);
    expect(outcome.tierUsed).toBe('none');
    expect(outcome.bookings).toEqual([]);
  });

  it('falls back cleanly when invoke itself throws', async () => {
    const fake = new FakeTransport(async () => {
      throw new Error('network down');
    });
    const service = new TieredParseService({ cloudFunctions: fake });
    const outcome = await service.parse(TIER1_MISS);
    expect(outcome.tierUsed).toBe('none');
    expect(outcome.bookings).toEqual([]);
  });

  it('does not call tier 3 while offline', async () => {
    const fake = hitTransport();
    const service = new TieredParseService({
      cloudFunctions: fake,
      isOnline: () => false,
    });
    const outcome = await service.parse(TIER1_MISS);
    expect(fake.calls).toHaveLength(0);
    expect(outcome.tierUsed).toBe('none');
  });

  it('does not call tier 3 when no client is configured', async () => {
    const service = new TieredParseService({ cloudFunctions: null });
    const outcome = await service.parse(TIER1_MISS);
    expect(outcome.tierUsed).toBe('none');
    expect(outcome.bookings).toEqual([]);
  });

  it('does not call tier 3 for blank text', async () => {
    const fake = hitTransport();
    const service = new TieredParseService({ cloudFunctions: fake });
    const outcome = await service.parse('   ');
    expect(fake.calls).toHaveLength(0);
    expect(outcome.tierUsed).toBe('none');
  });

  it('refuses malformed bookings in a hit response', async () => {
    const fake = new FakeTransport(async () => ({
      data: { ok: true, tier: 3, bookings: [{ kind: 'flight', carrier: 'SQ' }], notes: [] },
      error: null,
    }));
    const service = new TieredParseService({ cloudFunctions: fake });
    const outcome = await service.parse(TIER1_MISS);
    expect(outcome.tierUsed).toBe('none');
    expect(outcome.bookings).toEqual([]);
  });
});
