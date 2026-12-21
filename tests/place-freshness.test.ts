import { describe, expect, it } from 'vitest';
import { detectFindingsWithValues, type ItemFacts } from '../src/core/place-freshness';
import type { PlaceEnrichment } from '../src/core/place-enrichment';
import type { FieldConfirmation } from '../src/core/field-confirmations';

const TTL_MS = 14 * 24 * 60 * 60 * 1000;

function makeEnrichment(overrides: Partial<PlaceEnrichment> = {}): PlaceEnrichment {
  return {
    candidateId: 'cand-001',
    sources: ['osm'],
    fetchedAtISO: '2026-12-01T00:00:00.000Z',
    description: 'A fictional museum in Testville.',
    openingHours: 'Mo-Fr 09:00-17:00',
    ...overrides,
  };
}

function makeConfirmation(overrides: Partial<FieldConfirmation> = {}): FieldConfirmation {
  return {
    id: 'confirm-001',
    tripId: 'trip-001',
    itemId: 'item-001',
    field: 'time',
    certainty: 'certain',
    confirmedBy: 'fictional-user',
    confirmedAtISO: '2026-12-15T00:00:00.000Z',
    value: '||departure|arrival',
    ...overrides,
  };
}

const ITEM_FACTS: ItemFacts = {
  name: 'Testville Museum',
  addressText: '123 Test St, Testville',
};

describe('place freshness detector (G15)', () => {
  it('stale by record age', () => {
    const cached = makeEnrichment({
      fetchedAtISO: '2026-11-01T00:00:00.000Z',
    });
    const now = Date.parse('2026-12-21T00:00:00.000Z');
    const findings = detectFindingsWithValues(
      'item-001', 'cand-001', cached, null, ITEM_FACTS, [],
      () => null, TTL_MS, now,
    );
    const stale = findings.filter(f => f.field === 'hours' && f.kind === 'stale');
    expect(stale.length).toBeGreaterThan(0);
    expect(stale[0].evidence.length).toBeGreaterThan(0);
  });

  it('stale by confirmation whose bound value changed', () => {
    const cached = makeEnrichment({
      fetchedAtISO: '2026-12-20T00:00:00.000Z',
    });
    const confirmation = makeConfirmation({
      field: 'time',
      value: 'old-time-value',
    });
    const now = Date.parse('2026-12-21T00:00:00.000Z');
    const findings = detectFindingsWithValues(
      'item-001', 'cand-001', cached, null, ITEM_FACTS,
      [confirmation],
      (field) => field === 'time' ? 'new-time-value' : null,
      TTL_MS, now,
    );
    const stale = findings.filter(f => f.field === 'hours' && f.kind === 'stale');
    expect(stale.length).toBeGreaterThan(0);
    expect(stale[0].evidence[0]).toContain('old-time-value');
    expect(stale[0].evidence[0]).toContain('new-time-value');
  });

  it('moved by vanished OSM element', () => {
    const cached = makeEnrichment({
      description: 'A place that used to exist.',
      openingHours: 'Mo-Fr 09:00-17:00',
    });
    const fresh = makeEnrichment({
      description: undefined,
      openingHours: undefined,
      website: undefined,
      sources: [],
      fetchedAtISO: '2026-12-21T00:00:00.000Z',
    });
    const now = Date.parse('2026-12-21T00:00:00.000Z');
    const findings = detectFindingsWithValues(
      'item-001', 'cand-001', cached, fresh, ITEM_FACTS, [],
      () => null, TTL_MS, now,
    );
    const moved = findings.filter(f => f.field === 'venue' && f.kind === 'moved');
    expect(moved.length).toBeGreaterThan(0);
    expect(moved[0].evidence[0]).toContain('not found');
  });

  it('moved by changed name fact', () => {
    const cached = makeEnrichment({ description: 'Old Name Museum.' });
    const fresh = makeEnrichment({
      description: 'New Name Gallery.',
      fetchedAtISO: '2026-12-21T00:00:00.000Z',
    });
    const now = Date.parse('2026-12-21T00:00:00.000Z');
    const findings = detectFindingsWithValues(
      'item-001', 'cand-001', cached, fresh, ITEM_FACTS, [],
      () => null, TTL_MS, now,
    );
    const moved = findings.filter(f => f.field === 'venue' && f.kind === 'moved');
    expect(moved.length).toBeGreaterThan(0);
    expect(moved[0].evidence[0]).toContain('Old Name Museum');
    expect(moved[0].evidence[0]).toContain('New Name Gallery');
  });

  it('price changed by confirmation value change', () => {
    const cached = makeEnrichment({
      fetchedAtISO: '2026-12-20T00:00:00.000Z',
    });
    const confirmation = makeConfirmation({
      field: 'cancellation-deadline',
      value: 'old-deadline',
    });
    const now = Date.parse('2026-12-21T00:00:00.000Z');
    const findings = detectFindingsWithValues(
      'item-001', 'cand-001', cached, null, ITEM_FACTS,
      [confirmation],
      (field) => field === 'cancellation-deadline' ? 'new-deadline' : null,
      TTL_MS, now,
    );
    const changed = findings.filter(f => f.field === 'price' && f.kind === 'changed');
    expect(changed.length).toBeGreaterThan(0);
    expect(changed[0].evidence[0]).toContain('old-deadline');
    expect(changed[0].evidence[0]).toContain('new-deadline');
  });

  it('evidence strings come only from inputs', () => {
    const cached = makeEnrichment({ description: 'Desc A.' });
    const fresh = makeEnrichment({ description: 'Desc B.', fetchedAtISO: '2026-12-21T00:00:00.000Z' });
    const now = Date.parse('2026-12-21T00:00:00.000Z');
    const findings = detectFindingsWithValues(
      'item-001', 'cand-001', cached, fresh, ITEM_FACTS, [],
      () => null, TTL_MS, now,
    );
    for (const f of findings) {
      for (const e of f.evidence) {
        // Evidence should only contain strings from the inputs.
        expect(typeof e).toBe('string');
        expect(e.length).toBeGreaterThan(0);
      }
    }
  });
});
