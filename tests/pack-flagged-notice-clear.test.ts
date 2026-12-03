import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { flaggedBookingsNotice, type FlaggedBooking } from '../src/core/branches';

/**
 * Tests for the fix/pack-flagged-notice-clear defect (GPT 15):
 *
 * packFlaggedNotice was never assigned null after a clean resolve
 * or swap, so an earlier warning would stand for the rest of the
 * session. The fix sets the notice deterministically on every
 * outcome: a truthy flaggedBookingsNotice result sets the notice,
 * and a falsy one (clean success) sets it to null.
 *
 * The core function flaggedBookingsNotice is the shared derivation
 * both paths use; this test suite pins its null/non-null contract
 * so the deterministic assignment in the shell is correct by
 * construction. The shell wiring itself is pinned at the source
 * segment (the suite has no DOM pattern for a full Today render,
 * the same standard as tests/app-shell-defects.test.ts).
 *
 * The model's shipped fixtures named only a title; they are
 * completed here to full FlaggedBooking records, with the cases
 * and assertions unchanged.
 */

function flagged(title: string): FlaggedBooking {
  return {
    itemId: 'item_' + title,
    optionId: 'option_1',
    title,
    subtype: null,
    cutoffs: [],
    reason: 'kept and flagged',
  };
}

describe('flaggedBookingsNotice (pack-flagged-notice-clear contract)', () => {
  it('returns null when no bookings are flagged', () => {
    // An empty list: no flagged bookings at all.
    expect(flaggedBookingsNotice([])).toBeNull();
  });

  it('returns a non-null string when bookings are flagged', () => {
    // One flagged booking: the notice names it.
    const result = flaggedBookingsNotice([flagged('BA 123 London to Lisbon')]);
    expect(result).not.toBeNull();
    expect(typeof result).toBe('string');
    expect(result!.length).toBeGreaterThan(0);
    expect(result).toContain('BA 123');
  });

  it('an untitled booking uses an unquoted fallback, not the literal "A booking"', () => {
    const result = flaggedBookingsNotice([flagged('')]);
    expect(result).not.toBeNull();
    expect(result).not.toContain('"A booking"');
    expect(result).toBe('Booking a booking was kept and flagged: it needs cancelling or reassigning.');
    // A whitespace only title takes the same fallback.
    expect(flaggedBookingsNotice([flagged('   ')])).toBe(result);
  });

  it('names multiple flagged bookings', () => {
    const result = flaggedBookingsNotice([flagged('Flight A'), flagged('Hotel B')]);
    expect(result).not.toBeNull();
    expect(result).toContain('Flight A');
    expect(result).toContain('Hotel B');
  });
});

/**
 * Integration-level test for the shell's packFlaggedNotice
 * assignment pattern. This verifies the deterministic assignment
 * logic the fix introduces: the notice is set on every path, never
 * left stale.
 */
describe('packFlaggedNotice deterministic assignment pattern', () => {
  // Simulates the shell's resolve path after the fix.
  function resolvePackFlaggedNotice(
    flaggedBookings: FlaggedBooking[],
    tripId: string,
    dayId: string,
  ): { tripId: string; dayId: string; line: string } | null {
    const notice = flaggedBookingsNotice(flaggedBookings);
    // This is the exact pattern the fix uses in resolveTomorrowBranch:
    return notice ? { tripId, dayId, line: notice } : null;
  }

  it('clears a stale notice when the new resolve is clean', () => {
    // First resolve: flagged bookings produce a notice.
    const first = resolvePackFlaggedNotice([flagged('Hotel Lisbon')], 'trip_1', 'day_2');
    expect(first).not.toBeNull();
    expect(first!.line).toContain('Hotel Lisbon');

    // Second resolve on the same day: clean, no flagged bookings.
    // Before the fix, the first notice would persist. After the fix,
    // it is deterministically set to null.
    const second = resolvePackFlaggedNotice([], 'trip_1', 'day_2');
    expect(second).toBeNull();
  });

  // Simulates the shell's swap path after the fix.
  function swapPackFlaggedNotice(
    flaggedBookings: FlaggedBooking[],
    skippedCount: number,
    tripId: string,
    dayId: string,
  ): { tripId: string; dayId: string; line: string } | null {
    const notice = flaggedBookingsNotice(flaggedBookings);
    // This is the exact pattern the fix uses in swapTomorrowBranch:
    if (notice) {
      return { tripId, dayId, line: notice };
    } else if (skippedCount > 0) {
      return {
        tripId,
        dayId,
        line: 'Some items changed since the resolution and were left as they are.',
      };
    } else {
      return null;
    }
  }

  it('clears a stale notice when the swap is clean (no flagged, no skipped)', () => {
    // A previous resolve left a notice.
    const stale = swapPackFlaggedNotice([flagged('Flight X')], 0, 'trip_1', 'day_2');
    expect(stale).not.toBeNull();

    // A clean swap: no flagged bookings, no skipped items.
    const clean = swapPackFlaggedNotice([], 0, 'trip_1', 'day_2');
    expect(clean).toBeNull();
  });

  it('sets the notice when the swap has skipped items but no flagged bookings', () => {
    const result = swapPackFlaggedNotice([], 2, 'trip_1', 'day_2');
    expect(result).not.toBeNull();
    expect(result!.line).toContain('left as they are');
  });

  it('prefers the flagged notice over the skipped notice', () => {
    const result = swapPackFlaggedNotice([flagged('Stay Porto')], 3, 'trip_1', 'day_2');
    expect(result).not.toBeNull();
    expect(result!.line).toContain('Stay Porto');
    expect(result!.line).not.toContain('left as they are');
  });
});

/**
 * The shell wiring pins: the resolve and swap closures inside
 * renderToday must assign packFlaggedNotice deterministically, so
 * a clean outcome clears a notice an earlier outcome left standing.
 * On master the resolve assigned only inside `if (notice)` and the
 * swap had no final else, so both pins fail there.
 */
describe('packFlaggedNotice shell wiring (source segment)', () => {
  const appSource = readFileSync(new URL('../src/ui/app.ts', import.meta.url), 'utf8');
  const squash = (text: string): string => text.replace(/\s+/g, ' ');

  it('resolveTomorrowBranch assigns the notice deterministically, null on clean success', () => {
    const segment = squash(
      appSource.slice(
        appSource.indexOf('const resolveTomorrowBranch'),
        appSource.indexOf('const swapTomorrowBranch'),
      ),
    );
    expect(segment).toContain(
      'this.packFlaggedNotice = notice ? { tripId, dayId: targetDay.id, line: notice } : null;',
    );
    expect(segment).not.toContain('if (notice) { this.packFlaggedNotice');
  });

  it('swapTomorrowBranch clears the notice on a fully clean swap', () => {
    const segment = squash(
      appSource.slice(
        appSource.indexOf('const swapTomorrowBranch'),
        appSource.indexOf('const recapEl'),
      ),
    );
    expect(segment).toContain('} else { this.packFlaggedNotice = null; }');
  });
});
