import { describe, expect, it } from 'vitest';
import type { Item, ItemEvent } from '../src/core/types';
import {
  countBenchPromotions,
  countSwaps,
  isBranchMember,
  isSwapEvent,
} from '../src/core/heuristics';
import { buildDayRecap } from '../src/core/recap';
import { buildWrapped } from '../src/core/wrapped';
import type { Day, Trip } from '../src/core/types';

// Panel 24, item 1: the evening recap and the trip wrapped used to count
// swaps and bench promotions by two different rules and told different
// stories about the same day. Both now count through this module; these
// tests pin the shared rules and the agreement itself.

function item(over: Partial<Item> & { id: string }): Item {
  return {
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'anchor',
    title: over.id,
    notes: '',
    startMin: null,
    endMin: null,
    durationMin: null,
    leaveByBufferMin: null,
    conditions: null,
    booking: null,
    branchId: null,
    branchOptionId: null,
    status: 'planned',
    sortOrder: 0,
    costAmount: null,
    costCurrency: null,
    createdBy: 'u',
    visibility: 'private',
    createdAtISO: '2025-06-01T00:00:00Z',
    ...over,
  };
}

function event(id: string, itemId: string, type: ItemEvent['type']): ItemEvent {
  return { id, tripId: 'trip_1', itemId, type, atISO: '2025-06-10T20:00:00Z', detail: '' };
}

const branchItem = item({ id: 'b1', branchId: 'br', branchOptionId: 'opt' });
const halfBranch = item({ id: 'b2', branchId: 'br', branchOptionId: null });
const benchItem = item({ id: 'bench1', kind: 'bench' });
const byId = new Map([branchItem, halfBranch, benchItem].map((i) => [i.id, i] as const));

describe('shared swap and promotion counting', () => {
  it('requires both branch fields for membership', () => {
    expect(isBranchMember(branchItem)).toBe(true);
    expect(isBranchMember(halfBranch)).toBe(false);
    expect(isSwapEvent(event('e', 'b2', 'moved'), halfBranch)).toBe(false);
  });

  it('counts a moved event on a branch member once, however often it appears', () => {
    const events = [event('e1', 'b1', 'moved'), event('e1', 'b1', 'moved'), event('e2', 'b1', 'moved')];
    expect(countSwaps(events, byId)).toBe(2);
  });

  it('counts nothing for events whose item no longer exists', () => {
    const events = [event('e1', 'ghost', 'moved'), event('e2', 'ghost', 'promoted')];
    expect(countSwaps(events, byId)).toBe(0);
    expect(countBenchPromotions(events, byId)).toBe(0);
  });

  it('makes the recap and the wrapped agree on the same log', () => {
    const day: Day = { id: 'day_1', tripId: 'trip_1', date: '2025-06-10', title: 'Day', note: '' };
    const trip: Trip = {
      id: 'trip_1',
      title: 'Trip',
      startDate: '2025-06-10',
      endDate: '2025-06-10',
      destinations: [],
      createdBy: 'u',
      createdAtISO: '2025-06-01T00:00:00Z',
    };
    const items = [branchItem, benchItem];
    const events = [
      event('e1', 'b1', 'moved'),
      event('e1', 'b1', 'moved'),
      event('e2', 'bench1', 'promoted'),
      event('e3', 'ghost', 'promoted'),
    ];
    const recap = buildDayRecap({ day, items, events, checks: [] });
    const wrapped = buildWrapped({ trip, days: [day], items, events, checks: [] });
    expect(recap.swaps).toBe(1);
    expect(wrapped.swaps).toBe(recap.swaps);
    expect(recap.benchPromotions).toBe(1);
    expect(wrapped.benchPromotions).toBe(recap.benchPromotions);
  });
});
