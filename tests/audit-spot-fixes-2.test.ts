// Audit spot fixes, second landing (whole tree audit settlements,
// slices 52 and 53, Dec 21, 2026): the trivially easy confirmed
// fixes, pinned. S52-1, S52-2, and S52-4 are pinned by behavior;
// S53-1 by the detector's unchanged output plus the absence of the
// removed dead names; S53-2 by a source pin in the style of the
// slice 47 F7 pin. S52-3 is comment only and carries no test: the
// behavior its comments describe is already pinned by
// tests/pass3-slice05-money-budget.test.ts. All data fictional.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { suggestPrefs } from '../src/core/learned-prefs';
import { defaultBookingNeedsCheck } from '../src/core/now-mode';
import { jetLagPlanFor } from '../src/core/jet-lag';
import { detectFindings, type ItemFacts } from '../src/core/place-freshness';
import { DEFAULT_PREFS, setPrefsForTest } from '../src/core/prefs';
import type { PlaceEnrichment } from '../src/core/place-enrichment';
import type { FieldConfirmation } from '../src/core/field-confirmations';
import type { Item } from '../src/core/types';

afterEach(() => setPrefsForTest(DEFAULT_PREFS));

const appSrc = readFileSync(join(process.cwd(), 'src/ui/app.ts'), 'utf8');
const freshnessSrc = readFileSync(join(process.cwd(), 'src/core/place-freshness.ts'), 'utf8');

function segment(src: string, startMarker: string, length: number): string {
  const at = src.indexOf(startMarker);
  expect(at, 'marker found: ' + startMarker).toBeGreaterThanOrEqual(0);
  return src.slice(at, at + length);
}

describe('S52-1: the learned wind down suggestion stays inside the day', () => {
  let n = 0;
  const mk = (dayId: string, title: string, startMin: number, endMin: number): Item => {
    n++;
    return { id: 'i' + n, tripId: 't', dayId, kind: 'anchor', title, notes: '', startMin, endMin, durationMin: endMin - startMin, leaveByBufferMin: null, conditions: null, booking: null, branchId: null, branchOptionId: null, status: 'planned', sortOrder: n, costAmount: null, costCurrency: null, createdBy: 'x', visibility: 'private', createdAtISO: '2027-01-01T00:00:00Z' } as Item;
  };
  const prefs = { wakeMin: 480, lunchMin: 750, dinnerMin: 1140, windDownMin: 1320 };

  it('caps the patch at 1439 when the pattern runs to midnight', () => {
    const items = ['d1', 'd2', 'd3', 'd4'].flatMap((d) => [mk(d, 'Walk', 600, 660), mk(d, 'Last stop', 1300, 1410)]);
    const s = suggestPrefs(items, prefs).find((x) => x.id === 'windDown');
    expect(s).toBeDefined();
    expect(s!.patch).toEqual({ windDownMin: 1439 });
    expect(s!.text).toContain('11:59 PM');
  });
});

describe('S52-2: a stored booking with no cutoffs field does not throw', () => {
  it('returns the missing check in cutoff entry', () => {
    const noCutoffs = {
      id: 'item_nocutoffs', tripId: 'trip_1', dayId: 'day_1', kind: 'booking',
      title: 'Flight to Porto', notes: '', startMin: 800, endMin: 900,
      durationMin: null, leaveByBufferMin: null, conditions: null,
      booking: {
        subtype: 'flight', provider: 'Fictional Air', reference: '',
        fromCity: 'Lisbon', fromCode: 'LIS', toCity: 'Porto', toCode: 'OPO',
      },
      branchId: null, branchOptionId: null, status: 'planned', sortOrder: 0,
      costAmount: null, costCurrency: null, createdBy: 'user_1', visibility: 'private',
      createdAtISO: '2027-01-01T00:00:00Z',
    } as unknown as Item;
    expect(() => defaultBookingNeedsCheck(noCutoffs)).not.toThrow();
    expect(defaultBookingNeedsCheck(noCutoffs).map((c) => c.kind)).toContain('missing-check-in-cutoff');
  });
});

describe('S52-4: jet lag plan times use the one clock formatter', () => {
  const flight = (from: string, to: string, dep: string, arr: string, toCity = to) =>
    ({
      id: 'f-' + from + to,
      kind: 'booking',
      title: 'Flight',
      status: 'planned',
      booking: { subtype: 'flight', fromCode: from, toCode: to, departureUtc: dep, arrivalUtc: arr, toCity },
    }) as never;

  it('names 24 hour times under the 24 hour setting', () => {
    const westFlight = flight('BKK', 'JFK', '2027-05-20T03:00:00Z', '2027-05-20T15:00:00Z', 'New York');
    setPrefsForTest({ timeFormat: '24' });
    try {
      const plan = jetLagPlanFor([westFlight], '2027-05-20');
      expect(plan).not.toBeNull();
      const texts = plan!.entries.map((e) => e.suggestion);
      expect(texts.some((t) => t.includes('16:00'))).toBe(true);
      expect(texts.some((t) => t.includes('PM'))).toBe(false);
    } finally {
      setPrefsForTest({ timeFormat: '12' });
    }
  });
});

describe('S53-1: detectFindings output is unchanged by the dead code removal', () => {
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

  const FACTS: ItemFacts = { name: 'Testville Museum', addressText: '123 Test St, Testville', costText: '10 coins' };

  it('age stale: an old enrichment record is stale', () => {
    const cached = makeEnrichment({ fetchedAtISO: '2026-11-01T00:00:00.000Z' });
    const now = Date.parse('2026-12-21T00:00:00.000Z');
    expect(detectFindings('item-001', 'cand-001', cached, null, FACTS, [], TTL_MS, now)).toEqual([
      {
        itemId: 'item-001', candidateId: 'cand-001', field: 'hours', kind: 'stale',
        evidence: ['Enrichment record is from 2026-11-01T00:00:00.000Z, older than the freshness window.'],
        lastVerifiedAtISO: '2026-11-01T00:00:00.000Z',
      },
    ]);
  });

  it('null value: an unbound time confirmation leaves the field stale', () => {
    const cached = makeEnrichment({ fetchedAtISO: '2026-12-20T00:00:00.000Z' });
    const confirmation = makeConfirmation({ value: null });
    const now = Date.parse('2026-12-21T00:00:00.000Z');
    expect(detectFindings('item-001', 'cand-001', cached, null, FACTS, [confirmation], TTL_MS, now)).toEqual([
      {
        itemId: 'item-001', candidateId: 'cand-001', field: 'hours', kind: 'stale',
        evidence: ['A previous check in has no bound value and cannot confirm this field.'],
        lastVerifiedAtISO: '2026-12-15T00:00:00.000Z',
      },
    ]);
  });

  it('moved: a changed description is a moved finding', () => {
    const cached = makeEnrichment({ fetchedAtISO: '2026-12-20T00:00:00.000Z' });
    const fresh = makeEnrichment({ fetchedAtISO: '2026-12-21T00:00:00.000Z', description: 'A fictional gallery in Testville.' });
    const now = Date.parse('2026-12-21T12:00:00.000Z');
    expect(detectFindings('item-001', 'cand-001', cached, fresh, FACTS, [], TTL_MS, now)).toEqual([
      {
        itemId: 'item-001', candidateId: 'cand-001', field: 'venue', kind: 'moved',
        evidence: ['Name or description changed from "A fictional museum in Testville." to "A fictional gallery in Testville.".'],
        lastVerifiedAtISO: '2026-12-21T00:00:00.000Z',
      },
    ]);
  });

  it('the removed dead names are gone from the module', () => {
    expect(freshnessSrc).not.toContain('hoursStaleByConfirmation');
    expect(freshnessSrc).not.toContain('priceConfirmations');
  });
});

describe('S53-2: sign out clears the plan best order registries', () => {
  it('the handler clear block names both Maps', () => {
    const body = segment(appSrc, 'querySelector(\'[data-action="sign-out"]\')', 2600);
    expect(body).toContain('activePlanProposals.clear()');
    expect(body).toContain('activeTodayProposals.clear()');
  });
});
