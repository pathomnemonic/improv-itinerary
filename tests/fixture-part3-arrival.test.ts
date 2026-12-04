import { describe, expect, it } from 'vitest';
import { buildPart3Fixture } from '../src/data/fixture-part3';

// The Mar 27 the hospital airport transfer runs to minute 1155 (its note
// plans 1.5 hours from the landing), so the Cuenca arrival item
// cannot start at 1140, 15 minutes before the transfer ends.
describe('fixture part 3 Cuenca arrival', () => {
  it('starts no earlier than the transfer that delivers him ends', () => {
    const { items } = buildPart3Fixture();
    const transfer = items.find((i) => i.title.startsWith('the hospital airport pickup'));
    const arrival = items.find((i) => i.title.startsWith('Arrive Cuenca'));
    expect(transfer).toBeDefined();
    expect(arrival).toBeDefined();
    expect(transfer!.endMin).toBe(1155);
    expect(arrival!.startMin).toBe(1155);
    expect(arrival!.startMin!).toBeGreaterThanOrEqual(transfer!.endMin!);
    // The evening chain after the arrival is untouched.
    expect(arrival!.endMin).toBe(1170);
  });
});
