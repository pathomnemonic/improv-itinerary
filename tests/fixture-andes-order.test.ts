import { describe, expect, it } from 'vitest';
import { buildAndesFixture } from '../src/data/fixture-andes';

// Family convention (fixture-part1.ts header): nextOrder is called
// once per item, so a generated item id's numeric suffix equals the
// item's sortOrder.
describe('fixture SE Asia order capture', () => {
  it('gives every generated item an id suffix equal to its sortOrder', () => {
    const { items } = buildAndesFixture();
    expect(items.length).toBe(40);
    for (const item of items) {
      const m = /^item-(.+)-(\d+)$/.exec(item.id);
      expect(m).not.toBeNull();
      expect(m![1]).toBe(item.dayId);
      expect(Number(m![2])).toBe(item.sortOrder);
    }
  });
});
