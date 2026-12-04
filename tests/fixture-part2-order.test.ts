import { describe, expect, it } from 'vitest';
import { buildPart2Fixture } from '../src/data/fixture-part2';

// Family convention (fixture-part1.ts header): nextOrder is called
// once per item, so a generated item id's numeric suffix equals the
// item's sortOrder.
describe('fixture part 2 order capture', () => {
  it('gives every generated item an id suffix equal to its sortOrder', () => {
    const { items } = buildPart2Fixture();
    expect(items.length).toBeGreaterThan(0);
    let generated = 0;
    for (const item of items) {
      const m = /^item-(.+)-(\d+)$/.exec(item.id);
      if (!m) continue;
      generated += 1;
      expect(m[1]).toBe(item.dayId);
      expect(Number(m[2])).toBe(item.sortOrder);
    }
    expect(generated).toBe(items.length);
  });
});
