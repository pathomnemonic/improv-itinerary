import { describe, expect, it } from 'vitest';
import { buildRailModel, neighbourId } from '../src/ui/map-rail';
import type { DayStop } from '../src/core/day-map';
import type { Item } from '../src/core/types';

const stop = (n: number, title: string, startMin: number | null, endMin: number | null, fixed = false): DayStop => ({
  item: { id: 'i' + n, title, startMin, endMin } as unknown as Item,
  coords: { lat: 0, lng: 0 },
  number: n,
  fixed,
  durationMin: null,
});

describe('map rail model', () => {
  const stops = [stop(1, 'Market', 540, 600), stop(2, 'Tram', 630, null, true), stop(3, 'Dinner', 1200, 1320)];
  it('one card per stop with time words, the leg, and the selection', () => {
    const m = buildRailModel(stops, ['12 minutes', null, null], 'i2');
    expect(m.cards.map((c) => c.title)).toEqual(['Market', 'Tram', 'Dinner']);
    expect(m.cards[0].when).toBe('9:00 AM to 10:00 AM');
    expect(m.cards[0].leg).toBe('12 minutes');
    expect(m.cards[1].selected).toBe(true);
    expect(m.cards[1].label).toBe('2, Tram, 10:30 AM');
  });
  it('the strip lays timed stops along the clock between 0 and 1', () => {
    const m = buildRailModel(stops, [], null);
    expect(m.strip).toHaveLength(3);
    expect(m.strip[0].from).toBe(0);
    expect(m.strip[2].to).toBe(1);
    expect(m.strip[1].to).toBeGreaterThan(m.strip[1].from);
  });
  it('fewer than two timed stops gives no strip, and an untimed stop says so', () => {
    const m = buildRailModel([stop(1, 'A', null, null), stop(2, 'B', 600, 660)], [], null);
    expect(m.strip).toEqual([]);
    expect(m.cards[0].label).toBe('1, A, no set time');
  });
  it('arrow neighbours stop at the ends', () => {
    const { cards } = buildRailModel(stops, [], null);
    expect(neighbourId(cards, 'i1', -1)).toBeNull();
    expect(neighbourId(cards, 'i1', 1)).toBe('i2');
    expect(neighbourId(cards, null, 1)).toBe('i1');
    expect(neighbourId([], null, 1)).toBeNull();
  });
});
