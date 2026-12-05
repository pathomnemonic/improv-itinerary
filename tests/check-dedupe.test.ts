import { describe, expect, it } from 'vitest';
import { dedupeChecks } from '../src/core/check-dedupe';
import type { Check } from '../src/core/types';

const mk = (id: string, title: string, generated = false): Check => ({
  id, tripId: 't', dayId: null, itemId: null, title, deadline: '2027-01-01', done: false,
  createdBy: 'u', createdAtISO: '2026-01-01T00:00:00Z', ...(generated ? { generated: true } : {}),
});

describe('check dedupe', () => {
  it('hides a generated check when the traveler wrote one naming the same form', () => {
    const out = dedupeChecks([
      mk('g', 'Thailand TDAC: window opens Dec 24', true),
      mk('a', 'File the Thailand Digital Arrival Card (TDAC)'),
      mk('g2', 'Travel insurance in place', true),
    ]);
    expect(out.map((c) => c.id)).toEqual(['a', 'g2']);
  });
  it('keeps both when nothing is shared', () => {
    expect(dedupeChecks([mk('g', 'Passport valid', true), mk('a', 'Buy a power adapter')])).toHaveLength(2);
  });
});
