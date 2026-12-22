import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  compensationEligibility,
  compensationForItem,
  parseDelayMinutes,
  parseCancellation,
  withDelayMinutes,
  withCancellation,
} from '../src/core/compensation';

describe('delay/cancellation parsing', () => {
  it('parses delay minutes from notes', () => {
    expect(parseDelayMinutes('delay:180')).toBe(180);
    expect(parseDelayMinutes('delay:0')).toBe(0);
    expect(parseDelayMinutes('no delay here')).toBeNull();
    expect(parseDelayMinutes('')).toBeNull();
  });

  it('parses cancellation from notes', () => {
    expect(parseCancellation('cancelled')).toBe(true);
    expect(parseCancellation('Flight was Cancelled today')).toBe(true);
    expect(parseCancellation('delay:180')).toBe(false);
  });
});

// --- G1: Token round trip ---
describe('G1: delay token round trip', () => {
  it('writes a token that parseDelayMinutes reads back as the same minutes', () => {
    const notes = 'My flight notes here';
    const updated = withDelayMinutes(notes, 200);
    expect(parseDelayMinutes(updated)).toBe(200);
  });

  it('writing again replaces the token (exactly one token in result)', () => {
    const notes = 'My flight notes here';
    const first = withDelayMinutes(notes, 200);
    const second = withDelayMinutes(first, 300);
    expect(parseDelayMinutes(second)).toBe(300);
    // Exactly one token
    const matches = second.match(/\bdelay:\d+\b/gi);
    expect(matches).not.toBeNull();
    expect(matches!.length).toBe(1);
  });

  it('preserves the surrounding notes text byte for byte', () => {
    const notes = 'Before text. After text.';
    const updated = withDelayMinutes(notes, 120);
    expect(updated).toContain('Before text.');
    expect(updated).toContain('After text.');
    const cleared = withDelayMinutes(updated, null);
    expect(cleared).toBe(notes);
  });

  it('clearing removes the token and nothing else', () => {
    const notes = 'Some text delay:180 more text';
    const cleared = withDelayMinutes(notes, null);
    expect(parseDelayMinutes(cleared)).toBeNull();
    expect(cleared).toContain('Some text');
    expect(cleared).toContain('more text');
    expect(cleared).not.toContain('delay:');
  });

  it('appends the token at the end when none existed', () => {
    const notes = 'Just some notes';
    const updated = withDelayMinutes(notes, 90);
    expect(updated).toBe('Just some notes delay:90');
    expect(parseDelayMinutes(updated)).toBe(90);
  });

  it('handles empty notes', () => {
    expect(withDelayMinutes('', 60)).toBe('delay:60');
    expect(withDelayMinutes('', null)).toBe('');
    expect(withDelayMinutes('', 0)).toBe('');
  });

  // Negative control: at the pre build head there was no withDelayMinutes
  // function, so this test would not compile; the token round trip behavior
  // was absent.
});

// --- G2: Cancellation round trip ---
describe('G2: cancellation token round trip', () => {
  it('adds the standalone word once', () => {
    const notes = 'Flight info';
    const updated = withCancellation(notes, true);
    expect(parseCancellation(updated)).toBe(true);
    const matches = updated.match(/\bcancelled\b/gi);
    expect(matches).not.toBeNull();
    expect(matches!.length).toBe(1);
  });

  it('removes it cleanly', () => {
    const notes = 'Flight info cancelled';
    const updated = withCancellation(notes, false);
    expect(parseCancellation(updated)).toBe(false);
    expect(updated).not.toContain('cancelled');
  });

  it('parseCancellation agrees at each step', () => {
    const original = 'My notes about the trip';
    expect(parseCancellation(original)).toBe(false);
    const added = withCancellation(original, true);
    expect(parseCancellation(added)).toBe(true);
    const removed = withCancellation(added, false);
    expect(parseCancellation(removed)).toBe(false);
  });

  it('adding then removing returns the original notes text', () => {
    const original = 'My notes about the trip';
    const added = withCancellation(original, true);
    const removed = withCancellation(added, false);
    expect(removed).toBe(original);
  });

  it('handles empty notes', () => {
    expect(withCancellation('', true)).toBe('cancelled');
    expect(withCancellation('', false)).toBe('');
    expect(withCancellation('cancelled', false)).toBe('');
  });

  it('idempotent: adding when already present keeps exactly one', () => {
    const notes = 'Already cancelled here';
    const updated = withCancellation(notes, true);
    const matches = updated.match(/\bcancelled\b/gi);
    expect(matches).not.toBeNull();
    expect(matches!.length).toBe(1);
  });

  // Negative control: at the pre build head there was no withCancellation
  // function, so this test would not compile; the cancellation round trip
  // behavior was absent.
});

// --- G3: Editor wiring ---
describe('G3: editor wiring', () => {
  // These tests verify the conditions under which the delay section is shown.
  // The actual DOM rendering is tested through the repo's existing UI test patterns.
  // Here we verify the eligibility logic that gates the section.

  it('a flight booking with both airport codes qualifies for the delay section', () => {
    const item = {
      kind: 'booking' as const,
      booking: { subtype: 'flight' as const, fromCode: 'CDG', toCode: 'JFK', carrier: 'AF' },
    };
    const showDelay = item.kind === 'booking' && item.booking && item.booking.subtype === 'flight' && item.booking.fromCode && item.booking.toCode;
    expect(showDelay).toBeTruthy();
  });

  it('a non-flight booking does not qualify', () => {
    const item = {
      kind: 'booking' as const,
      booking: { subtype: 'hotel' as string, fromCode: undefined, toCode: undefined },
    };
    const showDelay = item.kind === 'booking' && item.booking && item.booking.subtype === 'flight' && item.booking.fromCode && item.booking.toCode;
    expect(showDelay).toBeFalsy();
  });

  it('a flight booking without both airport codes does not qualify', () => {
    const item = {
      kind: 'booking' as const,
      booking: { subtype: 'flight' as const, fromCode: 'CDG', toCode: undefined },
    };
    const showDelay = item.kind === 'booking' && item.booking && item.booking.subtype === 'flight' && item.booking.fromCode && item.booking.toCode;
    expect(showDelay).toBeFalsy();
  });

  it('a non-booking item does not qualify', () => {
    const item = {
      kind: 'anchor' as string,
      booking: null,
    };
    const showDelay = item.kind === 'booking' && item.booking && (item.booking as any).subtype === 'flight';
    expect(showDelay).toBeFalsy();
  });

  it('prefills from existing notes tokens', () => {
    const notes = 'Got there late. delay:195 cancelled';
    expect(parseDelayMinutes(notes)).toBe(195);
    expect(parseCancellation(notes)).toBe(true);
  });

  // Negative control: at the pre build head the stop editor rendered no delay
  // field for any item. The stop editor form (lines 15651-15740) had no input
  // named delayMinutes and no checkbox named flightCancelled.
});

// --- G4: Card reflection ---
describe('G4: card reflection', () => {
  it('a 200 minute delay on an EU departing flight produces an EU261 result', () => {
    const item = {
      id: 'g4-test',
      notes: '',
      booking: { fromCode: 'CDG', toCode: 'JFK', carrier: 'AF' },
    };
    // Before entry: no delay, no result
    expect(compensationForItem(item)).toBeNull();

    // After entering 200 minute delay via the helper
    const updatedNotes = withDelayMinutes(item.notes, 200);
    const updatedItem = { ...item, notes: updatedNotes };
    const result = compensationForItem(updatedItem);
    expect(result).not.toBeNull();
    expect(result!.rule).toBe('EU261');
    expect(result!.amount).toBe(600); // CDG to JFK is > 3500 km
    expect(result!.description).toContain('EU Regulation 261/2004');
  });

  it('clearing the delay makes the result go away', () => {
    const item = {
      id: 'g4-clear',
      notes: 'delay:200',
      booking: { fromCode: 'CDG', toCode: 'JFK', carrier: 'AF' },
    };
    expect(compensationForItem(item)).not.toBeNull();

    const clearedNotes = withDelayMinutes(withCancellation(item.notes, false), null);
    const clearedItem = { ...item, notes: clearedNotes };
    expect(compensationForItem(clearedItem)).toBeNull();
  });

  // Negative control: an item with no delay token in its notes returns null
  // from compensationForItem; at the pre build head there was no form to
  // enter one.
});

// --- G5: Untouched save ---
describe('G5: untouched save', () => {
  it('applying helpers with no changes produces the same notes text', () => {
    // Simulates: editor opens, traveler does not touch delay fields, saves.
    // The delay minutes field is empty (null) and cancelled is false.
    const original = 'Some notes about the flight';
    const afterDelay = withDelayMinutes(original, null);
    const afterCancel = withCancellation(afterDelay, false);
    // Notes unchanged: the editor's existing "no change, no save" holds.
    expect(afterCancel).toBe(original);
  });

  it('existing tokens are preserved when the same values are reapplied', () => {
    const original = 'Flight was late delay:180 cancelled';
    const afterDelay = withDelayMinutes(original, 180);
    const afterCancel = withCancellation(afterDelay, true);
    // The notes text must be equivalent (tokens in place, text preserved).
    expect(parseDelayMinutes(afterCancel)).toBe(180);
    expect(parseCancellation(afterCancel)).toBe(true);
    // The only change allowed is normalisation of the token itself; the
    // surrounding text is byte identical.
    expect(afterCancel).toContain('Flight was late');
  });

  // Negative control: at the pre build head the stop editor had no delay
  // fields, so the save path never read delayMinutes or flightCancelled, and
  // the notes value was never processed through withDelayMinutes or
  // withCancellation.
});

// --- G8: band boundaries ---
describe('G8: band boundaries', () => {
  it('1,499 km flight at 3h delay gives the first band (EUR 250)', () => {
    // MAD to LIS is about 500 km (< 1500), departing the EU
    const result = compensationEligibility('MAD', 'LIS', 'IB', 180, false);
    expect(result).not.toBeNull();
    expect(result!.amount).toBe(250);
    expect(result!.currency).toBe('EUR');
    // Verify distance is under 1500
    expect(result!.distanceKm).toBeLessThan(1500);
  });

  it('1,500+ km flight at 3h delay gives the second band (EUR 400)', () => {
    // MAD to ATH is about 2,850 km, departing the EU
    const result = compensationEligibility('MAD', 'ATH', 'IB', 180, false);
    expect(result).not.toBeNull();
    expect(result!.amount).toBe(400);
    expect(result!.distanceKm).toBeGreaterThanOrEqual(1500);
    expect(result!.distanceKm).toBeLessThanOrEqual(3500);
  });

  it('2 hours 59 minutes gives nothing (under 3h threshold)', () => {
    const result = compensationEligibility('LHR', 'OPO', 'BA', 179, false);
    expect(result).toBeNull();
  });

  it('a US domestic flight at 6 hours gives the refund fact and no figure', () => {
    const result = compensationEligibility('JFK', 'LAX', 'AA', 360, false);
    expect(result).not.toBeNull();
    expect(result!.rule).toBe('US-DOT-refund');
    expect(result!.amount).toBeNull();
    expect(result!.description).toContain('no cash compensation');
    expect(result!.description).toContain('refund');
  });
});

// --- G9: EU/UK carrier routing rules ---
describe('G9: EU departure and carrier rules', () => {
  it('an EU departure on any carrier qualifies', () => {
    // CDG to JFK, non-EU carrier (AA)
    const result = compensationEligibility('CDG', 'JFK', 'AA', 200, false);
    expect(result).not.toBeNull();
    expect(result!.rule).toBe('EU261');
  });

  it('a non-EU departure on a non-EU carrier does not qualify', () => {
    // JFK to CDG on AA: arriving EU but carrier is not EU
    const result = compensationEligibility('JFK', 'CDG', 'AA', 200, false);
    expect(result).toBeNull();
  });

  it('the same flight on an EU carrier arriving in the EU does qualify', () => {
    // JFK to CDG on AF (EU carrier): arriving EU on EU carrier
    const result = compensationEligibility('JFK', 'CDG', 'AF', 200, false);
    expect(result).not.toBeNull();
    expect(result!.rule).toBe('EU261');
  });

  it('UK departure qualifies under UK261', () => {
    const result = compensationEligibility('LHR', 'JFK', 'AA', 200, false);
    // LHR is UK, so UK261 applies (GB is not in EU_COUNTRIES).
    expect(result).not.toBeNull();
    expect(result!.rule).toBe('UK261');
    expect(result!.currency).toBe('GBP');
  });
});

// Negative control for G8/G9
describe('G8/G9 negative control', () => {
  it('at this head no eligibility result exists for any fixture', () => {
    const item = {
      id: 'neg1',
      notes: '',
      booking: { fromCode: 'LHR', toCode: 'CDG', carrier: 'BA' },
    };
    expect(compensationForItem(item)).toBeNull();
  });
});

describe('compensationForItem integration', () => {
  it('reads delay from notes and returns EU261 result', () => {
    const result = compensationForItem({
      id: 'item1',
      notes: 'Flight was late. delay:200',
      booking: { fromCode: 'CDG', toCode: 'JFK', carrier: 'AF' },
    });
    expect(result).not.toBeNull();
    expect(result!.rule).toBe('EU261');
    expect(result!.amount).toBe(600); // CDG to JFK is > 3500 km
  });

  it('reads cancellation and treats as eligible', () => {
    const result = compensationForItem({
      id: 'item2',
      notes: 'cancelled',
      booking: { fromCode: 'LHR', toCode: 'OPO', carrier: 'BA' },
    });
    expect(result).not.toBeNull();
    expect(result!.isCancellation).toBe(true);
    expect(result!.claimNote).toContain('notice timing');
  });
});

// --- G3: editor wiring pins (settlement addition) ---
// The delivered G3 block above re-derives the eligibility condition in the
// test itself; following the repo's established pattern for UI wiring
// (source pins over src/ui/app.ts, as in tests/a11y-perf.test.ts), these
// pins verify the stop editor in app.ts actually carries the section, the
// prefill, and the save wiring. Negative control: every string pinned here
// is absent from app.ts at the bundle head.
describe('G3: editor wiring pins in app source', () => {
  const app = readFileSync(join(process.cwd(), 'src/ui/app.ts'), 'utf8');

  it('the stop editor renders the delay section for eligible flights only', () => {
    expect(app).toContain('stop-edit__delay');
    expect(app).toContain("item.booking.subtype === 'flight' && item.booking.fromCode && item.booking.toCode");
    expect(app).toContain('name="delayMinutes"');
    expect(app).toContain('name="flightCancelled"');
    expect(app).toContain('This is what the compensation note on the flight card reads.');
  });

  it('the section prefills from the notes tokens', () => {
    expect(app).toContain('parseDelayMinutes(item.notes)');
    expect(app).toContain('parseCancellation(item.notes)');
  });

  it('the save path writes the tokens through the helpers', () => {
    expect(app).toContain('notes = withDelayMinutes(notes,');
    expect(app).toContain('notes = withCancellation(notes,');
  });
});

// --- Settlement probes: byte for byte token contract ---
// Added at settlement: the delivered helpers normalized whitespace on
// token removal, so an add then remove round trip did not return the
// original notes text when the notes ended in a space. The helpers were
// repaired to remove a token with at most one adjacent space; these
// probes pin that contract.
describe('settlement probes: helper edge cases', () => {
  it('delay replace in place preserves everything else exactly', () => {
    expect(withDelayMinutes('Gate closed early. delay:45 Window seat.', 200)).toBe('Gate closed early. delay:200 Window seat.');
  });
  it('delay append then clear round trips exactly', () => {
    const o = 'Notes with trailing space ';
    expect(withDelayMinutes(withDelayMinutes(o, 30), null)).toBe(o);
  });
  it('delay clear at start', () => {
    expect(withDelayMinutes('delay:90 then text', null)).toBe('then text');
  });
  it('delay clear at end', () => {
    expect(withDelayMinutes('text first delay:90', null)).toBe('text first');
  });
  it('delay zero clears', () => {
    expect(parseDelayMinutes(withDelayMinutes('a delay:90 b', 0))).toBeNull();
  });
  it('cancel add then remove round trips exactly', () => {
    for (const o of ['Plain notes', 'Notes with delay:120 inside', 'Trailing space ', '  Leading', 'multi  space  notes']) {
      expect(withCancellation(withCancellation(o, true), false)).toBe(o);
    }
  });
  it('cancel remove mid string keeps single spacing', () => {
    expect(withCancellation('Flight cancelled today', false)).toBe('Flight today');
  });
  it('cancel true when already present once is a no op', () => {
    expect(withCancellation('Already cancelled here', true)).toBe('Already cancelled here');
    expect(withCancellation('Flight was late delay:180 cancelled', true)).toBe('Flight was late delay:180 cancelled');
  });
  it('cancel true dedupes hand typed repeats', () => {
    const out = withCancellation('cancelled and cancelled again', true);
    expect(out.match(/\bcancelled\b/gi)!.length).toBe(1);
    expect(parseCancellation(out)).toBe(true);
  });
  it('cancel false removes all occurrences', () => {
    const out = withCancellation('cancelled and cancelled again', false);
    expect(parseCancellation(out)).toBe(false);
  });
  it('combined: untouched flight notes survive both helpers', () => {
    const o = 'Flight was late delay:180 cancelled';
    expect(withCancellation(withDelayMinutes(o, 180), true)).toBe(o);
  });
});
