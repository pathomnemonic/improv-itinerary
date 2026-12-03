import { describe, expect, it } from 'vitest';
import { buildPart2Fixture } from '../src/data/fixture-part2';

// The Taquile Island item runs 7:30 to 11:00 AM (startMin 450, endMin
// 660), a 210 minute span; its durationMin must agree.
describe('fixture part 2 Taquile Island duration', () => {
  it('matches the item start and end span', () => {
    const { items } = buildPart2Fixture();
    const sonIslet = items.find((i) => i.title.startsWith('Taquile Island'));
    expect(sonIslet).toBeDefined();
    expect(sonIslet!.startMin).toBe(450);
    expect(sonIslet!.endMin).toBe(660);
    expect(sonIslet!.durationMin).toBe(210);
    expect(sonIslet!.durationMin).toBe(sonIslet!.endMin! - sonIslet!.startMin!);
  });

  it('has no part 2 item whose durationMin contradicts its start and end', () => {
    const { items } = buildPart2Fixture();
    for (const item of items) {
      if (item.startMin !== null && item.endMin !== null && item.durationMin !== null) {
        expect(item.durationMin).toBe(item.endMin - item.startMin);
      }
    }
  });
});
