import { describe, expect, it } from 'vitest';
import {
  blankDeadSections,
  parseTier1,
  type ParsedStay,
} from '../src/parse/tier1';

// Nabeshima D4 (2026-12-03): a CANCELLED hotel in a markdown
// table imported as an active stay. The cancelled paste below is
// recreated verbatim from the Nabeshima fixture on branch
// test/simulated-traveler-nabeshima-2026-12-03-1612 (fictional
// data only). Two shapes defeated blankDeadSections:
//   - the segment heading carries CANCELLED mid line, not in the
//     end of line stamp position DEAD_CANCELLED_RE requires;
//   - the only other cancellation marker is a Status table row,
//     also mid line, and it stands AFTER the hotel and date rows
//     that define the stay, so forward only blanking from the
//     marker could never reach them anyway.

function stays(text: string): ParsedStay[] {
  return parseTier1(text).bookings.filter((b): b is ParsedStay => b.kind === 'hotel');
}

const NABESHIMA_CANCELLED = `**Segment 3 — CANCELLED BOOKING (Ghost record)**

| Field | Detail |
|---|---|
| **Hotel** | Suva Grand Pacific (fictional) |
| **Address** | Victoria Parade 22, Suva, Fiji |
| **Check-in** | 08 Jun 2026 |
| **Check-out** | 10 Jun 2026 |
| **Room** | Heritage King |
| **Rate** | FJD 420 / night × 2 nights |
| **Confirmation** | SGP-0608-NABE |
| **Status** | ❌ **CANCELLED** — cancelled 15 May 2026. Refund processed to card ending 4471. Cancellation ref: SGP-CXL-29918. |
| **Notes** | *Originally part of the itinerary. Plans changed — traveler decided to go to Tonga instead. The cancellation email is in the same inbox thread as the active bookings.* |`;

const ACTIVE_TABLE_STAY = `**Segment 3 — Hotel booking**

| Field | Detail |
|---|---|
| **Hotel** | Suva Grand Pacific (fictional) |
| **Address** | Victoria Parade 22, Suva, Fiji |
| **Check-in** | 08 Jun 2026 |
| **Check-out** | 10 Jun 2026 |
| **Room** | Heritage King |
| **Rate** | FJD 420 / night × 2 nights |
| **Confirmation** | SGP-0608-NABE |
| **Status** | CONFIRMED |
| **Notes** | *Cancellation policy: free cancellation until 01 Jun 2026. If this stay is cancelled by the hotel, a full refund applies.* |`;

describe('cancelled table shaped stays (Nabeshima D4)', () => {
  it('does not import the cancelled Suva Grand Pacific table stay', () => {
    expect(stays(NABESHIMA_CANCELLED)).toHaveLength(0);
  });

  it('blankDeadSections blanks every table row of the cancelled stay', () => {
    const blanked = blankDeadSections(NABESHIMA_CANCELLED);
    expect(blanked).not.toContain('Suva Grand Pacific');
    expect(blanked).not.toContain('08 Jun 2026');
    expect(blanked).not.toContain('SGP-0608-NABE');
  });

  it('a cancelled heading alone blanks the table block that follows it', () => {
    const noStatus = NABESHIMA_CANCELLED.split('\n')
      .filter((l) => !l.includes('**Status**'))
      .join('\n');
    expect(stays(noStatus)).toHaveLength(0);
  });

  it('negative control: an active table stay with similar cancellation wording still imports', () => {
    const found = stays(ACTIVE_TABLE_STAY);
    expect(found).toHaveLength(1);
    expect(found[0].checkInDate).toBe('2026-06-08');
    expect(found[0].checkOutDate).toBe('2026-06-10');
  });

  it('negative control: a Status row saying not cancelled does not blank the stay', () => {
    const text = ACTIVE_TABLE_STAY.replace('CONFIRMED', 'CONFIRMED — not cancelled');
    expect(stays(text)).toHaveLength(1);
  });

  it('negative control: the active stay after a cancelled table in the same paste still imports', () => {
    const text = NABESHIMA_CANCELLED + '\n\n' + ACTIVE_TABLE_STAY.replace(
      'Suva Grand Pacific',
      'Harbor Lights Hotel',
    ).replace('08 Jun 2026', '12 Jun 2026').replace('10 Jun 2026', '14 Jun 2026');
    const found = stays(text);
    expect(found).toHaveLength(1);
    expect(found[0].propertyName).toContain('Harbor Lights Hotel');
  });
});
