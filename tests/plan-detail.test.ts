import { describe, expect, it } from 'vitest';
import { planDetailFor } from '../src/core/plan-detail';
import type { Item } from '../src/core/types';

const base = { title: 'Tram 28', notes: ' Sit on the left. ', startMin: 540, endMin: 600, booking: null, kind: 'anchor' } as unknown as Item;

describe('plan detail', () => {
  it('reads time and notes plainly', () => {
    const d = planDetailFor(base);
    expect(d.when).toBe('9:00 AM to 10:00 AM');
    expect(d.notes).toBe('Sit on the left.');
    expect(d.kindLabel).toBe('Planned stop');
  });
  it('handles ideas with no time', () => {
    const d = planDetailFor({ ...base, kind: 'bench', startMin: null, endMin: null } as Item);
    expect(d.when).toBe('No time set');
    expect(d.kindLabel).toBe('Idea');
  });
});
