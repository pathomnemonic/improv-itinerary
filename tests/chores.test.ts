import { describe, expect, it } from 'vitest';
import { choresIn } from '../src/core/chores';
import type { Item } from '../src/core/types';

const base = {
  tripId: 't', dayId: 'd', kind: 'anchor', notes: '', startMin: null, endMin: null, durationMin: null,
  leaveByBufferMin: null, conditions: null, booking: null, branchId: null, branchOptionId: null,
  status: 'planned', sortOrder: 1, costAmount: null, costCurrency: null, createdBy: 'u',
  visibility: 'private', createdAtISO: '2026-01-01T00:00:00Z',
} as const;
const mk = (id: string, title: string, extra: Partial<Item> = {}): Item => ({ ...base, id, title, ...extra }) as Item;

describe('chores found among day entries', () => {
  it('finds untimed chores and leaves real stops alone', () => {
    const items = [
      mk('a', 'Final pack to the cabin limit'),
      mk('b', 'Documents sweep and eSIM setup'),
      mk('c', 'Wander the old town'),
      mk('d', 'Buy tickets', { startMin: 600 }),
      mk('e', 'Print the boarding pass', { booking: {} as never }),
    ];
    expect(choresIn(items).map((i) => i.id)).toEqual(['a', 'b']);
  });
});
