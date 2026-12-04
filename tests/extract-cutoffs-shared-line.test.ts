import { describe, expect, it } from 'vitest';
import { extractCutoffs } from '../src/parse/tier1';

// fix/extract-cutoffs-shared-line: each cutoff label on a shared line
// reads the times in its own segment, so "Check-in closes 08:00,
// Boarding closes 08:30" yields both cutoffs instead of losing both.

describe('extractCutoffs shared line fix', () => {
  it('yields both cutoffs when two labels share one line', () => {
    const result = extractCutoffs(
      'Check-in closes 08:00, Boarding closes 08:30',
      '2027-05-15',
    );
    expect(result).toHaveLength(2);
    const checkin = result.find((c) => c.label === 'Check-in closes');
    const boarding = result.find((c) => c.label === 'Boarding closes');
    expect(checkin).toBeDefined();
    expect(boarding).toBeDefined();
    expect(checkin!.atISO).toBe('2027-05-15T08:00:00');
    expect(boarding!.atISO).toBe('2027-05-15T08:30:00');
  });

  it('still reads a single label on its own line', () => {
    const result = extractCutoffs(
      'Check-in closes 08:00',
      '2027-05-15',
    );
    expect(result).toHaveLength(1);
    expect(result[0].label).toBe('Check-in closes');
    expect(result[0].atISO).toBe('2027-05-15T08:00:00');
  });

  it('still reads labels on separate lines', () => {
    const result = extractCutoffs(
      'Check-in closes 08:00\nBoarding closes 08:30',
      '2027-05-15',
    );
    expect(result).toHaveLength(2);
    expect(result[0].atISO).toBe('2027-05-15T08:00:00');
    expect(result[1].atISO).toBe('2027-05-15T08:30:00');
  });

  it('yields both cutoffs for three labels on one line', () => {
    const result = extractCutoffs(
      'Check-in closes 07:30, Boarding closes 08:00, Gate closes 08:15',
      '2027-05-15',
    );
    expect(result).toHaveLength(3);
    const checkin = result.find((c) => c.label === 'Check-in closes');
    const boarding = result.find((c) => c.label === 'Boarding closes');
    const gate = result.find((c) => c.label === 'Gate closes');
    expect(checkin!.atISO).toBe('2027-05-15T07:30:00');
    expect(boarding!.atISO).toBe('2027-05-15T08:00:00');
    expect(gate!.atISO).toBe('2027-05-15T08:15:00');
  });

  it('drops a label whose segment has two times even on a shared line', () => {
    // The boarding segment carries two times; it should be dropped.
    const result = extractCutoffs(
      'Check-in closes 08:00, Boarding closes 08:30 or 08:45',
      '2027-05-15',
    );
    expect(result).toHaveLength(1);
    expect(result[0].label).toBe('Check-in closes');
    expect(result[0].atISO).toBe('2027-05-15T08:00:00');
  });

  it('still falls through to the next line for a bare label ending in colon', () => {
    const result = extractCutoffs(
      'Check-in closes:\n08:00',
      '2027-05-15',
    );
    expect(result).toHaveLength(1);
    expect(result[0].label).toBe('Check-in closes');
    expect(result[0].atISO).toBe('2027-05-15T08:00:00');
  });

  it('respects the labels filter on a shared line', () => {
    const result = extractCutoffs(
      'Check-in closes 08:00, Boarding closes 08:30',
      '2027-05-15',
      ['Check-in closes'],
    );
    expect(result).toHaveLength(1);
    expect(result[0].label).toBe('Check-in closes');
  });
});
