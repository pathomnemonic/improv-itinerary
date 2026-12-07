import { describe, expect, it } from 'vitest';
import { dateGuard } from '../src/core/date-guard';

let n = 0;
const flight = (from: string, to: string, depUtc: string, arrUtc: string, extra: Record<string, unknown> = {}) =>
  ({ id: 'f' + ++n, kind: 'booking', title: 'Flight ' + n, status: 'planned', booking: { subtype: 'flight', fromCode: from, toCode: to, departureUtc: depUtc, arrivalUtc: arrUtc, toCity: extra.toCity ?? to }, ...extra }) as never;
const stay = (title: string, checkInDate: string, address = '') =>
  ({ id: 'h' + ++n, kind: 'booking', title, status: 'planned', booking: { subtype: 'hotel', checkInDate, address } }) as never;

describe('date guard', () => {
  it('says nothing for a same-day flight', () => {
    expect(dateGuard([flight('JFK', 'ORD', '2027-05-01T14:00:00Z', '2027-05-01T17:00:00Z')])).toEqual([]);
  });

  it('notes a flight that lands the next local day', () => {
    // Narita 23:50 JST Sep 4 (14:50Z) to Sydney ~10h later: lands Sep 5 morning local.
    const f = dateGuard([flight('NRT', 'SYD', '2027-09-04T14:50:00Z', '2027-09-05T00:30:00Z', { toCity: 'Sydney' })]);
    expect(f[0]).toMatchObject({ kind: 'lands-next-day', severity: 'note' });
    expect(f[0].text).toContain('Sep 4');
    expect(f[0].text).toContain('Sep 5');
  });

  it('notes the date line: landing on an earlier calendar date', () => {
    // Sydney Sep 5 00:30 AEST (Sep 4 14:30Z) to LAX, 13h: lands Sep 4 evening local.
    const f = dateGuard([flight('SYD', 'LAX', '2027-09-04T14:30:00Z', '2027-09-05T03:30:00Z')]);
    expect(f[0].kind).toBe('lands-earlier-date');
  });

  it('warns when the hotel starts a day off the landing date', () => {
    const f = dateGuard([
      flight('NRT', 'SYD', '2027-09-04T14:50:00Z', '2027-09-05T00:30:00Z', { toCity: 'Sydney' }),
      stay('Harbour Hotel Sydney', '2027-09-04'),
    ]);
    expect(f.some((x) => x.kind === 'hotel-date-mismatch' && x.severity === 'warn')).toBe(true);
  });

  it('is quiet when the stay matches the landing date', () => {
    const f = dateGuard([
      flight('NRT', 'SYD', '2027-09-04T14:50:00Z', '2027-09-05T00:30:00Z', { toCity: 'Sydney' }),
      stay('Harbour Hotel Sydney', '2027-09-05'),
    ]);
    expect(f.some((x) => x.kind === 'hotel-date-mismatch')).toBe(false);
  });

  it('skips a flight with an airport it has no zone for, never guessing', () => {
    expect(dateGuard([flight('QQQ', 'SYD', '2027-09-04T14:50:00Z', '2027-09-05T00:30:00Z')])).toEqual([]);
  });
});
