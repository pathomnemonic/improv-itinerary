import { describe, it, expect } from 'vitest';
import type { Item, ItemEvent, ItemEventType } from '../src/core/types';
import type { BenchContext } from '../src/core/bench';
import { rankBench, dailyPromotionCap } from '../src/core/bench';
import { ManualWeatherProvider, applyReading } from '../src/services/weather';

let seq = 0;
function makeItem(overrides: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: 'item_' + seq,
    tripId: 'trip_1',
    dayId: 'day_1',
    kind: 'bench',
    title: 'Item ' + seq,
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
    sortOrder: seq,
    costAmount: null,
    costCurrency: null,
    createdBy: 'user_1',
    visibility: 'private',
    createdAtISO: '2025-01-01T00:00:00Z',
    ...overrides,
  };
}

let evSeq = 0;
function makeEvent(itemId: string, type: ItemEventType, atISO: string): ItemEvent {
  evSeq += 1;
  return { id: 'ev_' + evSeq, tripId: 'trip_1', itemId, type, atISO, detail: '' };
}

const ctx = (c: Partial<BenchContext>): BenchContext => ({
  energy: 'medium',
  weather: 'unknown',
  indoorsOnly: false,
  ...c,
});

describe('rain context', () => {
  it('drops an outdoor only item below an indoor one with verdicts intact', () => {
    const outdoor = makeItem({ title: 'Ridge walk', durationMin: 60, sortOrder: 0, conditions: { weather: 'dry' } });
    const indoor = makeItem({ title: 'Museum', durationMin: 60, sortOrder: 1, conditions: { weather: 'rain' } });
    const before = JSON.stringify([outdoor, indoor]);
    const ranked = rankBench([outdoor, indoor], 120, ctx({ weather: 'rain' }));
    expect(ranked.map((m) => m.item.id)).toEqual([indoor.id, outdoor.id]);
    expect(ranked[0].verdict).toBe('fits');
    expect(ranked[0].reason).toBe('bench.weather.rain-ready');
    expect(ranked[1].verdict).toBe('does-not-fit');
    expect(ranked[1].reason).toBe('bench.weather.needs-dry');
    // Context is view time only: items are untouched, and clear weather restores the fit.
    expect(JSON.stringify([outdoor, indoor])).toBe(before);
    const clear = rankBench([outdoor, indoor], 120, ctx({ weather: 'clear' }));
    expect(clear.every((m) => m.verdict === 'fits')).toBe(true);
  });

  it('works with the manual weather provider toggles', async () => {
    let toggles = ctx({ weather: 'clear' });
    const provider = new ManualWeatherProvider(() => toggles);
    toggles = { ...toggles, weather: 'rain' };
    const reading = await provider.currentConditions('Lisbon');
    expect(reading.weather).toBe('rain');
    expect(applyReading(ctx({ energy: 'low' }), reading)).toEqual(ctx({ energy: 'low', weather: 'rain' }));
  });
});

describe('unknown conditions', () => {
  it('stay visible, ranked below known fits and above does not fit', () => {
    const unknown = makeItem({ title: 'Something a friend mentioned', sortOrder: 0, conditions: null });
    const knownFit = makeItem({ title: 'Cafe', durationMin: 45, sortOrder: 1, conditions: { weather: 'rain', energy: 'low' } });
    const noFit = makeItem({ title: 'Kayak', durationMin: 45, sortOrder: 2, conditions: { weather: 'dry' } });
    const ranked = rankBench([unknown, knownFit, noFit], 120, ctx({ energy: 'low', weather: 'rain' }));
    expect(ranked.map((m) => m.item.id)).toEqual([knownFit.id, unknown.id, noFit.id]);
    expect(ranked[0].verdict).toBe('fits');
    expect(ranked[1].verdict).toBe('unknown');
    expect(ranked[1].reason).toBe('bench.weather.unstated');
    expect(ranked[2].verdict).toBe('does-not-fit');
  });

  it('stays visible when it is the only item', () => {
    const unknown = makeItem({ conditions: null, sortOrder: 0 });
    const ranked = rankBench([unknown], 120, ctx({ energy: 'low', weather: 'rain' }));
    expect(ranked).toHaveLength(1);
    expect(ranked[0].verdict).toBe('unknown');
  });
});

describe('low energy', () => {
  it('favors short durations', () => {
    const long = makeItem({ title: 'Long tour', durationMin: 120, sortOrder: 0, conditions: { energy: 'any' } });
    const short = makeItem({ title: 'Short stroll', durationMin: 20, sortOrder: 1, conditions: { energy: 'any' } });
    const ranked = rankBench([long, short], 120, ctx({ energy: 'low' }));
    expect(ranked.map((m) => m.item.id)).toEqual([short.id, long.id]);
    expect(ranked.map((m) => m.verdict)).toEqual(['fits', 'fits']);
  });
});

describe('daily promotion cap', () => {
  const a1 = makeItem({ kind: 'anchor', dayId: 'day_1' });
  const a2 = makeItem({ kind: 'anchor', dayId: 'day_1' });
  const a3 = makeItem({ kind: 'anchor', dayId: 'day_1' });
  const planned = makeItem({ kind: 'anchor', dayId: 'day_1' }); // anchor from the start
  const demoted = makeItem({ kind: 'bench', dayId: 'day_1' });
  const otherDay = makeItem({ kind: 'anchor', dayId: 'day_2' });
  const items = [a1, a2, a3, planned, demoted, otherDay];
  const events: ItemEvent[] = [
    makeEvent(a1.id, 'promoted', '2025-05-01T08:00:00Z'),
    makeEvent(a2.id, 'promoted', '2025-05-01T09:00:00Z'),
    makeEvent(a3.id, 'demoted', '2025-05-01T08:00:00Z'),
    makeEvent(a3.id, 'promoted', '2025-05-01T10:00:00Z'),
    makeEvent(demoted.id, 'promoted', '2025-05-01T12:00:00Z'),
    makeEvent(otherDay.id, 'promoted', '2025-05-01T13:00:00Z'),
  ];
  it('reports correctly', () => {
    const report = dailyPromotionCap('day_1', items, events, 2);
    expect(report.promotedCount).toBe(3);
    expect(report.promotedItemIds.sort()).toEqual([a1.id, a2.id, a3.id].sort());
    expect(report.exceeded).toBe(true);
    expect(report.overBy).toBe(1);
    expect(dailyPromotionCap('day_1', items, events, 3).exceeded).toBe(false);
    expect(dailyPromotionCap('day_2', items, events).exceeded).toBe(false);
  });
});

describe('closed days in the bench ranking', () => {
  const idea = { id: 'museum', title: 'Museum', kind: 'bench', status: 'planned', notes: 'Closed Mondays', durationMin: 60, conditions: null } as never;
  const base = { energy: 'medium', weather: 'unknown', indoorsOnly: false } as const;
  it('does not offer an idea that says it is closed that weekday', () => {
    // 2027-09-13 is a Monday.
    const r = rankBench([idea], 120, { ...base, dateISO: '2027-09-13' });
    expect(r[0].verdict).toBe('does-not-fit');
    expect(r[0].reason).toBe('bench.open.closed');
  });
  it('offers it on another day, and when no date is given', () => {
    expect(rankBench([idea], 120, { ...base, dateISO: '2027-09-14' })[0].verdict).not.toBe('does-not-fit');
    expect(rankBench([idea], 120, base)[0].verdict).not.toBe('does-not-fit');
  });
});
