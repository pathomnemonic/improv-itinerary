import { describe, expect, it } from 'vitest';
import { askTrip } from '../src/core/ask';
import { buildSearchIndex } from '../src/core/search';
import type { Day, Item } from '../src/core/types';

const days: Day[] = [
  { id: 'd1', tripId: 't', date: '2027-05-14', title: '', note: '' },
  { id: 'd2', tripId: 't', date: '2027-05-15', title: '', note: '' },
];
const base = { tripId: 't', status: 'planned', createdBy: 'u', sortOrder: 1 } as const;
const items = [
  { ...base, id: 'i1', dayId: 'd1', kind: 'anchor', title: 'Hotel Alfama check-in', startMin: 900 },
  { ...base, id: 'i2', dayId: 'd2', kind: 'anchor', title: 'Castle visit', startMin: 600 },
  { ...base, id: 'i3', dayId: 'd2', kind: 'bench', title: 'Pastel stop' },
] as unknown as Item[];
const index = buildSearchIndex(days, items, []);

describe('ask the app', () => {
  it('answers where the hotel is', () => {
    const a = askTrip(index, "Where's my hotel?", '2027-05-13');
    expect(a?.title).toBe('Your stay');
    expect(a?.lines[0]).toContain('Hotel Alfama');
    expect(a?.dayId).toBe('d1');
  });
  it('answers what is tomorrow, leaving benched ideas out', () => {
    const a = askTrip(index, 'what is tomorrow', '2027-05-14');
    expect(a?.lines).toEqual(['Castle visit']);
  });
  it('says so when nothing matches, and passes ordinary searches through', () => {
    expect(askTrip(index, 'when is my flight', '2027-05-14')?.lines[0]).toContain('Nothing like that');
    expect(askTrip(index, 'castle', '2027-05-14')).toBeNull();
  });
});
