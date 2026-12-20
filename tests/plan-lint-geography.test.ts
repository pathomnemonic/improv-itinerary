import { describe, expect, it } from 'vitest';
import { geographyFindings, lintDay } from '../src/core/plan-lint';
import type { Item } from '../src/core/types';

function stop(id: string, title: string, where: string): Item {
  return {
    id, tripId: 't', dayId: 'd', kind: 'anchor', title, notes: 'Where: ' + where,
    startMin: 600, endMin: 660, durationMin: 60, booking: null, status: 'planned',
  } as unknown as Item;
}
function flight(id: string, from: string, to: string): Item {
  return {
    id, tripId: 't', dayId: 'd', kind: 'booking', title: 'Flight', notes: '',
    startMin: 300, endMin: 480, durationMin: 180, status: 'planned',
    booking: { subtype: 'flight', provider: '', reference: '', address: '', cutoffs: [], fromCode: from, toCode: to },
  } as unknown as Item;
}

describe('geographyFindings: any source, any day', () => {
  it('flags sightseeing in a country the day never reaches', () => {
    const f = geographyFindings([flight('f', 'LIS', 'OPO'), stop('s', 'Old town walk', 'Hanoi, Vietnam')]);
    expect(f).toHaveLength(1);
    expect(f[0].kind).toBe('wrong-place');
    expect(f[0].text).toContain('Vietnam');
    expect(f[0].itemIds).toEqual(['s']);
  });
  it('stays quiet when the flight reaches the stop country', () => {
    expect(geographyFindings([flight('f', 'LIS', 'HAN'), stop('s', 'Old quarter', 'Hanoi, Vietnam')])).toEqual([]);
  });
  it('flags one day split over two countries with no way between', () => {
    const f = geographyFindings([stop('a', 'Market', 'Lisbon, Portugal'), stop('b', 'Temple', 'Bangkok, Thailand')]);
    expect(f).toHaveLength(1);
    expect(f[0].text).toContain('no flight or train');
  });
  it('never contradicts a leg end it cannot place', () => {
    const f = geographyFindings([flight('f', 'ZZZ', 'QQQ'), stop('s', 'Walk', 'Hanoi, Vietnam')]);
    expect(f).toEqual([]);
  });
  it('ignores stops with no stated place and cancelled stops', () => {
    const a = stop('a', 'Lunch', 'Hanoi, Vietnam');
    (a as { status: string }).status = 'dropped';
    expect(geographyFindings([a, stop('b', 'Coffee', '')])).toEqual([]);
  });
  it('is part of lintDay so every day surface gets it', () => {
    const f = lintDay({ date: '2027-03-01' }, [flight('f', 'LIS', 'OPO'), stop('s', 'Temple', 'Bangkok, Thailand')]);
    expect(f.some((x) => x.kind === 'wrong-place')).toBe(true);
  });
});

import { readFileSync } from 'node:fs';
describe('wiring', () => {
  const app = readFileSync('src/ui/app.ts', 'utf8');
  it('the Plan day card shows the geography note', () => {
    expect(app).toContain('geographyFindings(items)');
    expect(app).toContain('class="day-warn"');
  });
  it('Today still gets it through lintDay', () => {
    expect(app).toContain('lintDay(day, dayItems');
  });
});
