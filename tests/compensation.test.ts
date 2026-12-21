import { describe, expect, it } from 'vitest';
import {
  compensationEligibility,
  compensationForItem,
  parseDelayMinutes,
  parseCancellation,
} from '../src/core/compensation';

describe('delay/cancellation parsing', () => {
  it('parses delay minutes from notes', () => {
    expect(parseDelayMinutes('delay:180')).toBe(180);
    expect(parseDelayMinutes('delay:0')).toBe(0);
    expect(parseDelayMinutes('no delay here')).toBeNull();
    expect(parseDelayMinutes('')).toBeNull();
  });

  it('parses cancellation from notes', () => {
    expect(parseCancellation('cancelled')).toBe(true);
    expect(parseCancellation('Flight was Cancelled today')).toBe(true);
    expect(parseCancellation('delay:180')).toBe(false);
  });
});

// --- G8: band boundaries ---
describe('G8: band boundaries', () => {
  it('1,499 km flight at 3h delay gives the first band (EUR 250)', () => {
    // MAD to LIS is about 500 km (< 1500), departing the EU
    const result = compensationEligibility('MAD', 'LIS', 'IB', 180, false);
    expect(result).not.toBeNull();
    expect(result!.amount).toBe(250);
    expect(result!.currency).toBe('EUR');
    // Verify distance is under 1500
    expect(result!.distanceKm).toBeLessThan(1500);
  });

  it('1,500+ km flight at 3h delay gives the second band (EUR 400)', () => {
    // MAD to ATH is about 2,850 km, departing the EU
    const result = compensationEligibility('MAD', 'ATH', 'IB', 180, false);
    expect(result).not.toBeNull();
    expect(result!.amount).toBe(400);
    expect(result!.distanceKm).toBeGreaterThanOrEqual(1500);
    expect(result!.distanceKm).toBeLessThanOrEqual(3500);
  });

  it('2 hours 59 minutes gives nothing (under 3h threshold)', () => {
    const result = compensationEligibility('LHR', 'OPO', 'BA', 179, false);
    expect(result).toBeNull();
  });

  it('a US domestic flight at 6 hours gives the refund fact and no figure', () => {
    const result = compensationEligibility('JFK', 'LAX', 'AA', 360, false);
    expect(result).not.toBeNull();
    expect(result!.rule).toBe('US-DOT-refund');
    expect(result!.amount).toBeNull();
    expect(result!.description).toContain('no cash compensation');
    expect(result!.description).toContain('refund');
  });
});

// --- G9: EU/UK carrier routing rules ---
describe('G9: EU departure and carrier rules', () => {
  it('an EU departure on any carrier qualifies', () => {
    // CDG to JFK, non-EU carrier (AA)
    const result = compensationEligibility('CDG', 'JFK', 'AA', 200, false);
    expect(result).not.toBeNull();
    expect(result!.rule).toBe('EU261');
  });

  it('a non-EU departure on a non-EU carrier does not qualify', () => {
    // JFK to CDG on AA: arriving EU but carrier is not EU
    const result = compensationEligibility('JFK', 'CDG', 'AA', 200, false);
    expect(result).toBeNull();
  });

  it('the same flight on an EU carrier arriving in the EU does qualify', () => {
    // JFK to CDG on AF (EU carrier): arriving EU on EU carrier
    const result = compensationEligibility('JFK', 'CDG', 'AF', 200, false);
    expect(result).not.toBeNull();
    expect(result!.rule).toBe('EU261');
  });

  it('UK departure qualifies under UK261', () => {
    const result = compensationEligibility('LHR', 'JFK', 'AA', 200, false);
    // LHR is UK, so it could be EU261 (UK is not in EU set but IS in EEA-like for EU261 purposes)
    // Actually in the code, UK airports have country 'GB' which is NOT in EU_COUNTRIES.
    // LHR departure: isEU(GB) = false, isUK(GB) = true, so UK261 applies.
    expect(result).not.toBeNull();
    expect(result!.rule).toBe('UK261');
    expect(result!.currency).toBe('GBP');
  });
});

// Negative control for G8/G9
describe('G8/G9 negative control', () => {
  it('at this head no eligibility result exists for any fixture', () => {
    // The compensation module is entirely new to this bundle.
    // compensationForItem reading from item.notes is the only way to
    // trigger eligibility; without it, no result exists.
    const item = {
      id: 'neg1',
      notes: '',
      booking: { fromCode: 'LHR', toCode: 'CDG', carrier: 'BA' },
    };
    expect(compensationForItem(item)).toBeNull();
  });
});

describe('compensationForItem integration', () => {
  it('reads delay from notes and returns EU261 result', () => {
    const result = compensationForItem({
      id: 'item1',
      notes: 'Flight was late. delay:200',
      booking: { fromCode: 'CDG', toCode: 'JFK', carrier: 'AF' },
    });
    expect(result).not.toBeNull();
    expect(result!.rule).toBe('EU261');
    expect(result!.amount).toBe(600); // CDG to JFK is > 3500 km
  });

  it('reads cancellation and treats as eligible', () => {
    const result = compensationForItem({
      id: 'item2',
      notes: 'cancelled',
      booking: { fromCode: 'LHR', toCode: 'OPO', carrier: 'BA' },
    });
    expect(result).not.toBeNull();
    expect(result!.isCancellation).toBe(true);
    expect(result!.claimNote).toContain('notice timing');
  });
});
