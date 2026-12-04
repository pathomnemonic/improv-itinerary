import { describe, expect, it } from 'vitest';
import { parseTier1 } from '../src/parse/tier1';
import type { ParsedTransport } from '../src/parse/tier1';

// ---------------------------------------------------------------------------
// fix/air-leg-override-precedence (GPT 2, code-pass-02-slice-38,
// Dec 1, 2026): the multi stop pass's relabeled ETD and ETA lines
// take precedence over any labeled times in the sector window, so
// each leg of a multi stop route keeps its own printed dep and arr.
//
// The defect: the pass appended "\nETD: ..." and "\nETA: ..." lines
// to windowText and called build(), whose .match() reads from the
// top. A sector that already printed its own ETD or ETA line (a
// route summary or the previous leg's labeled time) supplied both
// legs' times, and the per leg values appended last were never read.
// The seen key then blocked any later correction.
//
// The fix: the override lines are prepended instead of appended, so
// .match() finds the per leg values first.
// ---------------------------------------------------------------------------

function airLegs(text: string): ParsedTransport[] {
  return parseTier1(text).bookings.filter(
    (b): b is ParsedTransport => b.kind === 'transport' && b.mode === 'air',
  );
}

// A multi stop helicopter route: the sector window carries the first
// leg's "Heli ETD OBY:" label (which produces an ETD line in the
// window), and the second leg's dep/arr come from a "dep ... arr ..."
// line relabeled into ETD and ETA overrides. Before the fix, the
// second leg took the first leg's ETD because .match() found the
// existing ETD line in the window before the appended override.
const MULTI_STOP_HELI = [
  'Helicopter charter voucher',
  'Booking reference: HELI-001',
  '---',
  'Heli ETD OBY: 22-MAY-2027 08:30',
  'ETD: 08:30',
  'ETA: 09:15',
  'OBY → KUS → RKV',
  'dep 10:00 arr 11:45',
  '---',
].join('\n');

describe('air leg override precedence (fix/air-leg-override-precedence)', () => {
  it('the second leg of a multi stop route keeps its own dep and arr, not the first leg ETD', () => {
    const legs = airLegs(MULTI_STOP_HELI);
    // Two legs expected: OBY→KUS and KUS→RKV.
    expect(legs.length).toBe(2);

    const leg1 = legs.find((l) => l.fromName === 'OBY' && l.toName === 'KUS');
    const leg2 = legs.find((l) => l.fromName === 'KUS' && l.toName === 'RKV');

    expect(leg1).toBeDefined();
    expect(leg2).toBeDefined();

    // Leg 1: departure from the Heli ETD OBY line → 08:30 = 510 min.
    expect(leg1!.departMin).toBe(8 * 60 + 30);

    // Leg 2: departure and arrival from the "dep 10:00 arr 11:45" line.
    // Before the fix, leg 2 incorrectly took 08:30 (the sector's
    // existing ETD) instead of its own 10:00. After the fix, the
    // prepended override is found first by .match().
    expect(leg2!.departMin).toBe(10 * 60);
    expect(leg2!.arriveMin).toBe(11 * 60 + 45);
  });

  it('a first leg with only an ETD override (no ETA) still reads its departure correctly', () => {
    const legs = airLegs(MULTI_STOP_HELI);
    const leg1 = legs.find((l) => l.fromName === 'OBY' && l.toName === 'KUS');
    expect(leg1).toBeDefined();
    // The first leg's ETD is 08:30 from the relabeled Heli ETD line.
    expect(leg1!.departMin).toBe(8 * 60 + 30);
    // The first leg's call overrides only ETD, so its arrival still
    // comes from the window's own ETA line: 09:15 = 555 min. (The
    // model's draft asserted null here; that contradicts its own
    // fixture, which prints "ETA: 09:15" in the window. Corrected
    // at apply time, Dec 1, 2026.)
    expect(leg1!.arriveMin).toBe(9 * 60 + 15);
  });
});
